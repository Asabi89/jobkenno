"""
Connexion Google / Apple / LinkedIn, vérifiée côté serveur :
- Google, Apple : l'app obtient un `id_token` (OpenID Connect) ; on vérifie sa signature avec les clés
  publiques du fournisseur (JWKS), l'émetteur, l'audience (nos client IDs) et l'expiration.
- LinkedIn : l'app obtient un `code` d'autorisation (PKCE) ; le serveur l'échange contre un jeton d'accès
  puis lit le profil OpenID (`/v2/userinfo`).
Sans identifiant client configuré, le fournisseur est « indisponible » (503) : jamais de connexion simulée.
"""
from dataclasses import dataclass

import jwt
import requests
from django.conf import settings
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import AuthenticationFailed, PermissionDenied, ValidationError

from kenno.core.api.errors import Unavailable

from .models import SocialAccount, User, UserSettings

JWKS = {
    'google': ('https://www.googleapis.com/oauth2/v3/certs', ('https://accounts.google.com', 'accounts.google.com')),
    'apple': ('https://appleid.apple.com/auth/keys', ('https://appleid.apple.com',)),
}
LINKEDIN_TOKEN_URL = 'https://www.linkedin.com/oauth/v2/accessToken'
LINKEDIN_USERINFO_URL = 'https://api.linkedin.com/v2/userinfo'
_jwk_clients = {}


@dataclass
class Identity:
    provider: str
    subject: str
    email: str
    email_verified: bool
    first_name: str = ''
    last_name: str = ''


def _audiences(provider):
    return {'google': settings.GOOGLE_OAUTH_CLIENT_IDS, 'apple': settings.APPLE_OAUTH_CLIENT_IDS}[provider]


def signing_key(provider, token):
    """Clé publique du fournisseur pour ce jeton (mise en cache par PyJWKClient)."""
    if provider not in _jwk_clients:
        _jwk_clients[provider] = jwt.PyJWKClient(JWKS[provider][0], cache_keys=True, lifespan=3600)
    return _jwk_clients[provider].get_signing_key_from_jwt(token).key


def verify_id_token(provider, id_token):
    audiences = _audiences(provider)
    if not audiences:
        raise Unavailable(f'La connexion {provider.title()} n’est pas encore configurée sur le serveur.')
    try:
        claims = jwt.decode(id_token, signing_key(provider, id_token), algorithms=['RS256', 'ES256'],
                            audience=audiences, issuer=list(JWKS[provider][1]),
                            options={'require': ['exp', 'iat', 'iss', 'aud', 'sub']})
    except jwt.PyJWTError as exc:
        raise AuthenticationFailed(f'Jeton {provider.title()} invalide ({exc.__class__.__name__}).')
    verified = claims.get('email_verified') in (True, 'true')
    return Identity(provider, claims['sub'], (claims.get('email') or '').lower(), verified,
                    claims.get('given_name', ''), claims.get('family_name', ''))


def linkedin_identity(code, redirect_uri, code_verifier=''):
    if not (settings.LINKEDIN_CLIENT_ID and settings.LINKEDIN_CLIENT_SECRET):
        raise Unavailable('La connexion LinkedIn n’est pas encore configurée sur le serveur.')
    data = {'grant_type': 'authorization_code', 'code': code, 'redirect_uri': redirect_uri,
            'client_id': settings.LINKEDIN_CLIENT_ID, 'client_secret': settings.LINKEDIN_CLIENT_SECRET}
    if code_verifier:
        data['code_verifier'] = code_verifier
    try:
        tok = requests.post(LINKEDIN_TOKEN_URL, data=data, timeout=10)
        if tok.status_code != 200:
            raise AuthenticationFailed('Autorisation LinkedIn refusée ou expirée.')
        info = requests.get(LINKEDIN_USERINFO_URL, timeout=10,
                            headers={'Authorization': f"Bearer {tok.json()['access_token']}"})
        info.raise_for_status()
    except requests.RequestException:
        raise Unavailable('LinkedIn est injoignable, réessayez dans un instant.')
    c = info.json()
    return Identity('linkedin', c['sub'], (c.get('email') or '').lower(), bool(c.get('email_verified')),
                    c.get('given_name', ''), c.get('family_name', ''))


@transaction.atomic
def login_with(identity, *, role=User.Role.CANDIDATE, company_name='', first_name='', last_name=''):
    """
    1. compte déjà lié → connexion ; 2. sinon, adresse vérifiée chez le fournisseur et compte existant →
    liaison ; 3. sinon création du compte (adresse vérifiée). Renvoie (user, created).
    """
    link = SocialAccount.objects.select_related('user').filter(provider=identity.provider,
                                                               subject=identity.subject).first()
    created = False
    if link:
        user = link.user
    else:
        if not identity.email or not identity.email_verified:
            raise ValidationError({'email': ['Le fournisseur n’a pas confirmé votre adresse e-mail.']})
        user = User.objects.filter(email__iexact=identity.email).first()
        if user is None:
            from kenno.support.services import current_version

            from .models import LegalAcceptance
            if role == User.Role.RECRUITER and not company_name.strip():
                raise ValidationError({'company_name': ["Le nom de l'entreprise est obligatoire."]})
            user = User.objects.create_user(
                email=identity.email, password=None, role=role,
                first_name=(identity.first_name or first_name).strip(),
                last_name=(identity.last_name or last_name).strip(), email_verified_at=timezone.now())
            UserSettings.objects.create(user=user)
            for document in ('conditions', 'confidentialite'):
                LegalAcceptance.objects.create(user=user, document=document, version=current_version(document))
            if role == User.Role.RECRUITER:
                from kenno.companies.services import create_company_for_owner
                create_company_for_owner(user, company_name)
            created = True
        link = SocialAccount.objects.create(user=user, provider=identity.provider, subject=identity.subject,
                                            email=identity.email)
    if user.status == User.Status.SUSPENDED:
        raise PermissionDenied('Ce compte est suspendu. Contactez le support pour en savoir plus.')
    if user.status == User.Status.DELETED:
        raise AuthenticationFailed('Ce compte a été supprimé.')
    if not user.email_verified_at and identity.email_verified and identity.email == user.email:
        user.email_verified_at = timezone.now()
        user.save(update_fields=['email_verified_at', 'updated_at'])
    link.last_login_at = timezone.now()
    link.save(update_fields=['last_login_at', 'updated_at'])
    return user, created
