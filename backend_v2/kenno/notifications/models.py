"""Notifications in-app (le flux de l'écran Notifications) et suivi des envois push."""
from django.conf import settings
from django.db import models
from django.db.models import Q

from kenno.accounts.models import NOTIFICATION_TYPES
from kenno.core.models import BaseModel


class Notification(BaseModel):
    Type = models.TextChoices('Type', [(t, t) for t in NOTIFICATION_TYPES])

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='notifications')
    type = models.CharField(max_length=12, choices=Type.choices)
    title = models.CharField(max_length=160)
    body = models.CharField(max_length=500, blank=True)
    # Écran à ouvrir dans l'app (application, interview, conversation, job, offer…) et son identifiant.
    target = models.CharField(max_length=30, blank=True)
    target_id = models.CharField(max_length=64, blank=True)
    data = models.JSONField(default=dict, blank=True)
    read_at = models.DateTimeField(null=True, blank=True)
    pushed = models.BooleanField(default=False)

    class Meta:
        ordering = ['-created_at']
        indexes = [models.Index(fields=['user', '-created_at'], name='notif_user_recent'),
                   models.Index(fields=['user'], condition=Q(read_at__isnull=True), name='notif_unread')]
