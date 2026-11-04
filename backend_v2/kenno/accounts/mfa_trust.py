"""
Cookie signé « appareil de confiance » pour l'OTP web (Console Admin & Espace Recruteur).
Évite de redemander un code OTP pendant `MFA_TRUST_DAYS` jours (3 jours par défaut)
tant que le compte n'a pas changé de mot de passe.
"""
from django.conf import settings


def _cookie_name(space: str) -> str:
    return f'kenno_{space}_mfa_ok'


def _salt(space: str) -> str:
    return f'kenno.mfa.trust.{space}'


def _token_for(user) -> str:
    # Lié à l'ID utilisateur + empreinte du mot de passe : un changement de mot de passe invalide le cookie.
    return f'{user.pk}:{(user.password or "")[:24]}'


def _max_age() -> int:
    days = max(0, int(getattr(settings, 'MFA_TRUST_DAYS', 3)))
    return days * 24 * 3600


def is_mfa_trusted(request, user, space: str) -> bool:
    max_age = _max_age()
    if max_age <= 0 or not user:
        return False
    try:
        val = request.get_signed_cookie(_cookie_name(space), salt=_salt(space), max_age=max_age)
    except Exception:
        return False
    return val == _token_for(user)


def mark_mfa_trusted(response, user, space: str):
    max_age = _max_age()
    if max_age <= 0 or not user:
        return response
    response.set_signed_cookie(
        _cookie_name(space),
        _token_for(user),
        salt=_salt(space),
        max_age=max_age,
        httponly=True,
        samesite='Lax',
        secure=not settings.DEBUG,
    )
    return response
