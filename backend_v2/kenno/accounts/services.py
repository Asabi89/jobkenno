"""
Règles métier des comptes : inscription, codes e-mail, vérification, mots de passe, sessions, suppression RGPD.
Les vues n'appellent que ces fonctions.
"""
import hashlib
import hmac
import json
import secrets
from datetime import timedelta

from django.conf import settings
from django.contrib.auth.password_validation import validate_password
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import AuthenticationFailed, PermissionDenied, ValidationError
from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken
from rest_framework_simplejwt.tokens import RefreshToken

from kenno.core import audit, files, mail, privacy
from kenno.core.api.errors import Conflict
from kenno.core.queue import enqueue

from .models import EmailCode, LegalAcceptance, User, UserSettings



# ------------------------------------------------------------------ jetons de session
def issue_tokens(user):
    refresh = RefreshToken.for_user(user)
    refresh['role'] = user.role
    return {'access': str(refresh.access_token), 'refresh': str(refresh)}


def revoke_all_sessions(user):
    for token in OutstandingToken.objects.filter(user=user):
        BlacklistedToken.objects.get_or_create(token=token)


def logout(refresh_token):
    try:
        RefreshToken(refresh_token).blacklist()
    except Exception:
        # Jeton déjà révoqué ou expiré : la session est terminée de toute façon.
        pass


# ------------------------------------------------------------------ codes e-mail
def _hash_code(user, purpose, code):
    msg = f'{user.pk}:{purpose}:{code}'.encode()
    return hmac.new(settings.SECRET_KEY.encode(), msg, hashlib.sha256).hexdigest()


def issue_code(user, purpose, target=''):
    """Crée un code à 6 chiffres (les précédents du même usage sont invalidés) et l'envoie par e-mail
    (à `target` pour un changement d'adresse, sinon à l'adresse du compte)."""
    EmailCode.objects.filter(user=user, purpose=purpose, used_at__isnull=True).update(used_at=timezone.now())
    code = f'{secrets.randbelow(1_000_000):06d}'
    ttl = settings.EMAIL_CODE_TTL_MINUTES
    EmailCode.objects.create(user=user, purpose=purpose, code_hash=_hash_code(user, purpose, code),
                             expires_at=timezone.now() + timedelta(minutes=ttl), target=target)
    if purpose == EmailCode.Purpose.VERIFY:
        if user.role == User.Role.ADMIN or user.is_staff:
            template, subject = ('verification_code_admin', '[Console Admin Kenno] Code de sécurité 2FA')
        elif user.role == User.Role.RECRUITER:
            template, subject = ('verification_code_recruiter', '[Kenno Entreprise] Votre code de vérification')
        else:
            template, subject = ('verification_code', 'Votre code de vérification Kenno')
    else:
        template, subject = {
            EmailCode.Purpose.RESET: ('password_reset', 'Réinitialisation de votre mot de passe Kenno'),
            EmailCode.Purpose.DELETE: ('verification_code', 'Confirmez la suppression de votre compte Kenno'),
            EmailCode.Purpose.EMAIL: ('verification_code', 'Confirmez votre nouvelle adresse e-mail Kenno'),
        }[purpose]
    mail.send(template, target or user.email, subject,
              {'otp_digits': list(code), 'expiry_minutes': ttl, 'user_name': user.first_name or ''},
              text=f'Votre code Kenno : {code} (valable {ttl} minutes).')
    return code


def check_code(user, purpose, code):
    """
    Valide un code (usage unique). Le compteur d'essais est enregistré dans SA PROPRE transaction, validée avant
    toute autre écriture : une erreur de l'appelant ne peut pas l'annuler (sinon force brute possible).
    Ne pas appeler à l'intérieur d'un transaction.atomic() englobant.
    """
    if transaction.get_connection().in_atomic_block:
        raise RuntimeError('check_code doit être appelé hors transaction (compteur d’essais).')
    with transaction.atomic():
        entry = (EmailCode.objects.select_for_update()
                 .filter(user=user, purpose=purpose, used_at__isnull=True).order_by('-created_at').first())
        if entry is None or entry.expires_at < timezone.now():
            error = {'code': ['Code expiré. Demandez-en un nouveau.']}
        elif entry.attempts >= settings.EMAIL_CODE_MAX_ATTEMPTS:
            error = {'code': ['Trop d’essais. Demandez un nouveau code.']}
        else:
            entry.attempts += 1
            if hmac.compare_digest(entry.code_hash, _hash_code(user, purpose, str(code).strip())):
                entry.used_at, error = timezone.now(), None
            else:
                left = settings.EMAIL_CODE_MAX_ATTEMPTS - entry.attempts
                error = {'code': [f'Code incorrect ({left} essai(s) restant(s)).']}
            entry.save(update_fields=['attempts', 'used_at', 'updated_at'])
    if error:
        raise ValidationError(error)


# ------------------------------------------------------------------ inscription / vérification
@transaction.atomic
def register(*, email, password, first_name='', last_name='', role=User.Role.CANDIDATE, company_name='',
             accept_terms=False, request=None):
    if not accept_terms:
        raise ValidationError({'accept_terms': ['Acceptez les conditions d’utilisation pour créer un compte.']})
    if role not in (User.Role.CANDIDATE, User.Role.RECRUITER):
        raise ValidationError({'role': ['Rôle invalide.']})
    if role == User.Role.RECRUITER and not company_name.strip():
        raise ValidationError({'company_name': ["Le nom de l'entreprise est obligatoire."]})
    email = email.strip().lower()
    if User.objects.filter(email__iexact=email).exists():
        raise Conflict('Un compte existe déjà avec cet e-mail.')
    candidate = User(email=email, first_name=first_name.strip(), last_name=last_name.strip())
    try:
        validate_password(password, user=candidate)
    except Exception as exc:
        raise ValidationError({'password': list(getattr(exc, 'messages', [str(exc)]))})
    user = User.objects.create_user(email=email, password=password, first_name=first_name.strip(),
                                    last_name=last_name.strip(), role=role)
    UserSettings.objects.create(user=user)
    from kenno.support.services import current_version
    for document in ('conditions', 'confidentialite'):
        LegalAcceptance.objects.create(user=user, document=document, version=current_version(document),
                                       ip_address=audit.client_ip(request))
    if role == User.Role.RECRUITER:
        from kenno.companies.services import create_company_for_owner
        create_company_for_owner(user, company_name)
    issue_code(user, EmailCode.Purpose.VERIFY)
    return user


def verify_email(user, code):
    if user.email_verified_at:
        return user
    check_code(user, EmailCode.Purpose.VERIFY, code)
    user.email_verified_at = timezone.now()
    user.save(update_fields=['email_verified_at', 'updated_at'])
    if user.role == User.Role.CANDIDATE:
        mail.send('welcome_candidat', user.email, 'Bienvenue sur Kenno',
                  {'user_name': user.first_name, 'cta_url': f'{settings.FRONTEND_URL}/onboarding/objectif'})
    return user


def _check_new_email(user, email):
    email = (email or '').strip().lower()
    if not email:
        raise ValidationError({'email': ['Indiquez la nouvelle adresse.']})
    if email == user.email:
        raise ValidationError({'email': ['C’est déjà votre adresse.']})
    if User.objects.filter(email__iexact=email).exclude(pk=user.pk).exists():
        raise ValidationError({'email': ['Cette adresse est déjà utilisée par un autre compte.']})
    return email


def change_email(user, new_email, password=''):
    """
    Adresse pas encore vérifiée (faute de frappe à l'inscription) : remplacée tout de suite, nouveau code de
    vérification envoyé. Adresse vérifiée : mot de passe exigé, code envoyé à la NOUVELLE adresse ; le
    changement n'a lieu qu'après sa confirmation (`confirm_email_change`). Renvoie « verify » ou « confirm ».
    """
    email = _check_new_email(user, new_email)
    if not user.email_verified_at:
        user.email = email
        user.save(update_fields=['email', 'updated_at'])
        issue_code(user, EmailCode.Purpose.VERIFY)
        return 'verify'
    if user.has_usable_password() and not user.check_password(password or ''):
        raise ValidationError({'password': ['Mot de passe incorrect.']})
    issue_code(user, EmailCode.Purpose.EMAIL, target=email)
    return 'confirm'


def confirm_email_change(user, code, request=None):
    check_code(user, EmailCode.Purpose.EMAIL, code)
    entry = EmailCode.objects.filter(user=user, purpose=EmailCode.Purpose.EMAIL).order_by('-used_at').first()
    email = _check_new_email(user, entry.target if entry else '')
    old = user.email
    user.email, user.email_verified_at = email, timezone.now()
    user.save(update_fields=['email', 'email_verified_at', 'updated_at'])
    mail.send('security_alert', old, 'L’adresse e-mail de votre compte Kenno a été modifiée', {
        'user_name': user.first_name, 'change_time': timezone.localtime().strftime('%d/%m/%Y %H:%M'),
        'ip_address': (audit.client_ip(request) or '') if request else '',
        'security_url': f'{settings.FRONTEND_URL}/contact'},
        text=f'Votre adresse de connexion est désormais {email}.')
    return user


def resend_verification(user):
    if user.email_verified_at:
        raise Conflict('Cette adresse est déjà vérifiée.')
    issue_code(user, EmailCode.Purpose.VERIFY)


def authenticate(email, password):
    user = User.objects.filter(email__iexact=(email or '').strip()).first()
    if user is None or not user.check_password(password or ''):
        raise AuthenticationFailed('E-mail ou mot de passe incorrect.')
    if user.status == User.Status.SUSPENDED:
        raise PermissionDenied('Ce compte est suspendu. Contactez le support pour en savoir plus.')
    if user.status == User.Status.DELETED:
        raise AuthenticationFailed('E-mail ou mot de passe incorrect.')
    return user


# ------------------------------------------------------------------ mots de passe
def request_password_reset(email):
    """Ne révèle jamais si le compte existe : même réponse dans tous les cas."""
    user = User.objects.filter(email__iexact=(email or '').strip(), status=User.Status.ACTIVE).first()
    if user and user.has_usable_password():
        issue_code(user, EmailCode.Purpose.RESET)
    elif user:
        # Compte créé via Google / Apple / LinkedIn : le code permet aussi de définir un mot de passe.
        issue_code(user, EmailCode.Purpose.RESET)


def reset_password(email, code, new_password, request=None):
    user = User.objects.filter(email__iexact=(email or '').strip()).first()
    if user is None:
        raise ValidationError({'code': ['Code expiré. Demandez-en un nouveau.']})
    check_code(user, EmailCode.Purpose.RESET, code)
    with transaction.atomic():
        _set_password(user, new_password, request, 'Réinitialisation du mot de passe')
    if not user.email_verified_at:   # recevoir le code prouve la possession de l'adresse
        user.email_verified_at = timezone.now()
        user.save(update_fields=['email_verified_at', 'updated_at'])
    return user


@transaction.atomic
def change_password(user, current, new_password, request=None):
    if user.has_usable_password() and not user.check_password(current or ''):
        raise ValidationError({'current_password': ['Mot de passe actuel incorrect.']})
    _set_password(user, new_password, request, 'Modification du mot de passe')


def _set_password(user, new_password, request, event):
    try:
        validate_password(new_password, user=user)
    except Exception as exc:
        raise ValidationError({'new_password': list(getattr(exc, 'messages', [str(exc)]))})
    user.set_password(new_password)
    user.save(update_fields=['password', 'updated_at'])
    revoke_all_sessions(user)   # toutes les autres sessions sont fermées
    mail.send('security_alert', user.email, 'Votre mot de passe Kenno a été modifié', {
        'user_name': user.first_name, 'change_time': timezone.localtime().strftime('%d/%m/%Y %H:%M'),
        'ip_address': audit.client_ip(request) or '', 'user_agent': (request.META.get('HTTP_USER_AGENT', '')[:120]
                                                                     if request else ''),
        'security_url': f'{settings.FRONTEND_URL}/mot-de-passe'}, text=f'{event} effectuée.')


# ------------------------------------------------------------------ RGPD : export, suppression
def request_export(user):
    enqueue('kenno.accounts.tasks.build_export', user_id=str(user.id))


def build_export(user_id):
    user = User.objects.get(pk=user_id)
    content = json.dumps(privacy.build_export(user), ensure_ascii=False, indent=2, default=str).encode()
    stored = files.store_bytes(content, f'kenno-export-{timezone.now():%Y%m%d}.json', 'application/json',
                               'export', owner=user)
    link = files.signed_url(stored, ttl=7 * 24 * 3600)
    mail.send('data_export', user.email, 'Votre export de données Kenno', {
        'user_name': user.first_name, 'download_url': settings.API_PUBLIC_URL.rstrip('/') + link})


def request_deletion(user, password=None, code=None, request=None):
    """
    Suppression du compte : confirmée par le mot de passe (ou un code e-mail pour les comptes OAuth).
    Le compte est fermé tout de suite ; l'effacement définitif a lieu après le délai de rétractation.
    """
    if user.has_usable_password():
        if not user.check_password(password or ''):
            raise ValidationError({'password': ['Mot de passe incorrect.']})
    else:
        check_code(user, EmailCode.Purpose.DELETE, code or '')
    grace = settings.ACCOUNT_DELETION_GRACE_DAYS
    with transaction.atomic():
        _close_account(user, request, grace)


def _close_account(user, request, grace):
    user.status, user.deletion_requested_at = User.Status.DELETION_PENDING, timezone.now()
    user.save(update_fields=['status', 'deletion_requested_at', 'updated_at'])
    revoke_all_sessions(user)
    # L'effacement est fait par la tâche quotidienne `erase_due_accounts` une fois le délai écoulé.
    audit.record('account.deletion_requested', actor=user, request=request, target=user)
    mail.send('account_deletion', user.email, 'Suppression de votre compte Kenno', {'user_name': user.first_name},
              text=f'Votre compte sera définitivement effacé dans {grace} jours. Reconnectez-vous pour annuler.')


@transaction.atomic
def cancel_deletion(user):
    if user.status != User.Status.DELETION_PENDING:
        return user
    user.status, user.deletion_requested_at = User.Status.ACTIVE, None
    user.save(update_fields=['status', 'deletion_requested_at', 'updated_at'])
    return user


def due_for_erasure():
    limit = timezone.now() - timedelta(days=settings.ACCOUNT_DELETION_GRACE_DAYS)
    return User.objects.filter(status=User.Status.DELETION_PENDING, deletion_requested_at__lte=limit)


def erase(user_id):
    user = User.objects.filter(pk=user_id, status=User.Status.DELETION_PENDING).first()
    if user is None:   # suppression annulée entre-temps
        return
    with transaction.atomic():
        privacy.erase_user(user)
        if user.avatar_id:
            user.avatar.delete()
        user.social_accounts.all().delete()
        user.devices.all().delete()
        user.email = f'deleted-{user.id}@kenno.invalid'
        user.first_name = user.last_name = user.phone = ''
        user.avatar = None
        user.set_unusable_password()
        user.status, user.deleted_at = User.Status.DELETED, timezone.now()
        user.save()
        audit.record('account.erased', target=user)
