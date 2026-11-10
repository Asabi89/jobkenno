"""Signaux du candidat (apprentissage des recommandations), recherches enregistrées / alertes, historique."""
from django.conf import settings
from django.db import models

from kenno.core.models import BaseModel


class MatchSignal(BaseModel):
    class Kind(models.TextChoices):
        VIEW = 'view', 'Offre consultée'
        SAVE = 'save', 'Offre enregistrée'
        APPLY = 'apply', 'Candidature'
        DISMISS = 'dismiss', 'Pas intéressé'

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='match_signals')
    job = models.ForeignKey('jobs.Job', on_delete=models.CASCADE, related_name='+')
    kind = models.CharField(max_length=8, choices=Kind.choices)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['user', 'job', 'kind'], name='match_signal_once')]


class SavedSearch(BaseModel):
    """Recherche enregistrée ; avec `notify`, c'est une alerte qui envoie les nouvelles offres."""

    class Frequency(models.TextChoices):
        INSTANT = 'instant', 'Dès qu’une offre paraît'
        DAILY = 'daily', 'Une fois par jour'
        WEEKLY = 'weekly', 'Une fois par semaine'

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='saved_searches')
    label = models.CharField(max_length=160)
    query = models.JSONField(default=dict)            # mêmes paramètres que GET /jobs/
    notify = models.BooleanField(default=False)
    frequency = models.CharField(max_length=8, choices=Frequency.choices, default=Frequency.DAILY)
    channels = models.JSONField(default=list, blank=True)   # ['push', 'email'] ; vide = selon les réglages
    active = models.BooleanField(default=True)
    last_run_at = models.DateTimeField(null=True, blank=True)
    last_seen_at = models.DateTimeField(null=True, blank=True)   # dernière consultation par le candidat

    class Meta:
        ordering = ['-created_at']


class SearchHistory(BaseModel):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.CASCADE,
                             related_name='search_history')
    query = models.CharField(max_length=200)
    filters = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ['-created_at']
