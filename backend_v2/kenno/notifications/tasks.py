"""Envoi des push (file `mail`, avec les e-mails : même nature d'envoi sortant, réessayé)."""
from celery import shared_task

from kenno.core.api.errors import Unavailable


@shared_task(autoretry_for=(Unavailable,), retry_backoff=30, retry_backoff_max=900, max_retries=6)
def send_push(user_id, title, body, data):
    from kenno.accounts.models import DeviceToken

    from . import push
    from .models import Notification
    tokens = list(DeviceToken.objects.filter(user_id=user_id).values_list('token', flat=True))
    result = push.send(tokens, title, body, data)
    if result['invalid']:
        DeviceToken.objects.filter(token__in=result['invalid']).delete()
    if result['sent'] and data.get('notification_id'):
        Notification.objects.filter(pk=data['notification_id']).update(pushed=True)
    return result
