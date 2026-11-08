from django.conf import settings
from django.db import models

from kenno.core.models import BaseModel


class AIRequest(BaseModel):
    """Journal de chaque appel IA : traçabilité, coûts, quotas, qualité (jamais le contenu personnel complet)."""

    class Status(models.TextChoices):
        OK = 'ok', 'Réussi'
        INVALID = 'invalid', 'Réponse invalide'
        ERROR = 'error', 'Erreur'
        UNAVAILABLE = 'unavailable', 'Indisponible'

    user = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
                             related_name='ai_requests')
    feature = models.CharField(max_length=40, db_index=True)        # cv_extraction, letter, targeted_cv…
    prompt_version = models.CharField(max_length=20)
    model = models.CharField(max_length=60)
    status = models.CharField(max_length=12, choices=Status.choices)
    input_chars = models.PositiveIntegerField(default=0)
    prompt_tokens = models.PositiveIntegerField(default=0)
    completion_tokens = models.PositiveIntegerField(default=0)
    latency_ms = models.PositiveIntegerField(default=0)
    error = models.CharField(max_length=300, blank=True)

    class Meta:
        indexes = [models.Index(fields=['user', 'feature', 'created_at'])]
