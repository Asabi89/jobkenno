"""RGPD : notifications."""
from kenno.core.privacy import eraser, exporter

from .models import Notification


@exporter('notifications')
def export_notifications(user):
    return [{'type': n.type, 'title': n.title, 'body': n.body, 'at': n.created_at, 'read_at': n.read_at}
            for n in Notification.objects.filter(user=user)[:1000]]


@eraser('notifications')
def erase_notifications(user):
    Notification.objects.filter(user=user).delete()
