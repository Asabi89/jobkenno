"""Synchronisations des comptes connectés (file `sync`). Un compte en erreur n'arrête pas les autres."""
import logging

from celery import shared_task
from rest_framework.exceptions import AuthenticationFailed

from kenno.core.api.errors import Unavailable

logger = logging.getLogger('kenno.integrations.tasks')


@shared_task(autoretry_for=(Unavailable,), retry_backoff=60, max_retries=3)
def sync_account(account_id):
    from .models import ConnectedAccount
    from .services import sync_mail
    account = ConnectedAccount.objects.filter(pk=account_id, status='active').select_related('user').first()
    if account is None:
        return 0
    try:
        return sync_mail(account)
    except AuthenticationFailed:
        return 0          # compte passé « à reconnecter » ; l'écran Outils le montre


@shared_task
def sync_all_accounts():
    """Toutes les 30 min : nouvelles réponses des entreprises dans les messageries connectées."""
    from .models import ConnectedAccount
    ids = ConnectedAccount.objects.filter(status='active', sync_mail=True, provider__in=['gmail', 'outlook'],
                                          user__status='active').values_list('pk', flat=True)
    for pk in ids:
        sync_account.apply_async(args=[str(pk)], queue='sync')
    return len(ids)


@shared_task(autoretry_for=(Unavailable,), retry_backoff=60, max_retries=5)
def sync_interview(interview_id):
    from kenno.applications.models import Interview

    from .services import sync_interview as run
    interview = Interview.objects.filter(pk=interview_id).select_related('application__candidate',
                                                                         'application__job',
                                                                         'application__company').first()
    if interview is not None:
        try:
            run(interview)
        except AuthenticationFailed:
            pass


@shared_task(autoretry_for=(Unavailable,), retry_backoff=60, max_retries=3)
def import_avatar(user_id, url):
    """Photo LinkedIn → photo de profil (si aucune), validée comme un envoi normal (image, 2 Mo)."""
    from django.core.files.uploadedfile import SimpleUploadedFile

    from kenno.accounts.models import User
    from kenno.core import files
    from kenno.core.resilience import http_request
    user = User.objects.filter(pk=user_id).first()
    if user is None or user.avatar_id:
        return False
    resp = http_request('GET', url, timeout=10)
    if resp.status_code != 200 or len(resp.content) > 2 * 1024 * 1024:
        return False
    try:
        stored = files.store(SimpleUploadedFile('linkedin.jpg', resp.content), 'avatar', owner=user)
    except Exception:
        return False
    user.avatar = stored
    user.save(update_fields=['avatar', 'updated_at'])
    return True
