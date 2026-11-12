"""
Point d'entrée unique pour prévenir un utilisateur :

    notify(user, 'application', 'Candidature consultée', 'Fiducial a consulté votre candidature',
           target='application', target_id=app.pk,
           email=('application_viewed', 'Votre candidature a été consultée', {...}))

Chaque canal respecte les réglages de l'utilisateur (`UserSettings.notifications[type][canal]`) :
- in_app : notification enregistrée + évènement temps réel (pastilles mises à jour instantanément) ;
- push : envoyée par le worker via Expo, sauf pendant les heures calmes ;
- email : gabarit transactionnel, envoyé par le worker `mail`.
Tout part après commit : si l'action échoue, personne n'est prévenu d'une chose qui n'a pas eu lieu.
"""
import logging

from django.utils import timezone

from kenno.core import mail, realtime
from kenno.core.queue import enqueue

from .badges import badges_for
from .models import Notification

logger = logging.getLogger('kenno.notifications')


def _settings(user):
    from kenno.accounts.models import UserSettings
    obj, _ = UserSettings.objects.get_or_create(user=user)
    return obj


def in_quiet_hours(settings_, now=None):
    start, end = settings_.quiet_hours_start, settings_.quiet_hours_end
    if not start or not end:
        return False
    current = timezone.localtime(now or timezone.now()).time()
    return start <= current < end if start < end else (current >= start or current < end)


def notify(user, type_, title, body='', *, target='', target_id='', data=None, email=None, push=True,
           channels=None):
    """Crée la notification et déclenche les canaux voulus. `email` = (gabarit, sujet, contexte) ou None.
    `channels` restreint encore les canaux (ex. une alerte réglée « e-mail seulement »)."""
    if user is None or not getattr(user, 'is_active', False):
        return None
    prefs = _settings(user)

    def wants(channel):
        return (not channels or channel in channels) and prefs.wants(type_, channel)
    notification = None
    if wants('in_app'):
        notification = Notification.objects.create(user=user, type=type_, title=title[:160], body=body[:500],
                                                   target=target, target_id=str(target_id or ''),
                                                   data=data or {})
        realtime.push(user.pk, 'notification.created', serialize(notification))
        push_badges(user)
    if push and wants('push') and not in_quiet_hours(prefs) and user.devices.exists():
        enqueue('kenno.notifications.tasks.send_push', queue='mail', user_id=str(user.pk), title=title[:120],
                body=body[:240], data={'type': type_, 'target': target, 'target_id': str(target_id or ''),
                                       'notification_id': str(notification.pk) if notification else ''})
    if email and wants('email'):
        template, subject, context = email
        mail.send(template, user.email, subject, {'user_name': user.first_name, **(context or {})})
    return notification


def push_badges(user):
    realtime.push(user.pk, 'badges.updated', badges_for(user))


def serialize(n):
    return {'id': str(n.pk), 'type': n.type, 'title': n.title, 'body': n.body, 'target': n.target,
            'target_id': n.target_id, 'data': n.data, 'read_at': n.read_at.isoformat() if n.read_at else None,
            'created_at': n.created_at.isoformat()}


def mark_read(user, ids=None):
    qs = Notification.objects.filter(user=user, read_at__isnull=True)
    if ids is not None:
        qs = qs.filter(pk__in=ids)
    count = qs.update(read_at=timezone.now())
    if count:
        push_badges(user)
    return count
