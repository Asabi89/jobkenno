"""Aide et légal : FAQ éditable, documents légaux versionnés, demandes de contact (tickets)."""
from django.conf import settings
from django.db import models
from django.db.models import Q

from kenno.core.models import BaseModel


class FaqArticle(BaseModel):
    class Audience(models.TextChoices):
        ALL = 'all', 'Tous'
        CANDIDATE = 'candidate', 'Candidats'
        RECRUITER = 'recruiter', 'Recruteurs'

    question = models.CharField(max_length=255)
    answer = models.TextField()
    topic = models.CharField(max_length=40, blank=True)          # candidatures, entretiens, profil…
    audience = models.CharField(max_length=10, choices=Audience.choices, default=Audience.ALL)
    order = models.PositiveSmallIntegerField(default=0)
    published = models.BooleanField(default=True)

    class Meta:
        ordering = ['order', 'question']


class LegalDocument(BaseModel):
    """Une version d'un document légal. La version en vigueur est la dernière publiée ; l'acceptation des
    utilisateurs est tracée par version (`accounts.LegalAcceptance`)."""

    class Slug(models.TextChoices):
        CONDITIONS = 'conditions', 'Conditions d’utilisation'
        CONFIDENTIALITE = 'confidentialite', 'Politique de confidentialité'

    slug = models.CharField(max_length=20, choices=Slug.choices)
    version = models.CharField(max_length=20)
    title = models.CharField(max_length=160)
    sections = models.JSONField(default=list)        # [{title, body, items: []}]
    published_at = models.DateTimeField(null=True, blank=True)
    requires_acceptance = models.BooleanField(default=False)    # changement important : nouvelle acceptation

    class Meta:
        ordering = ['-published_at']
        constraints = [models.UniqueConstraint(fields=['slug', 'version'], name='legal_version_once')]


class SupportTicket(BaseModel):
    class Topic(models.TextChoices):
        QUESTION = 'question', 'Question sur Kenno'
        BUG = 'bug', 'Problème technique'
        DATA = 'data', 'Données personnelles'
        RECRUITER = 'recruiter', 'Je suis recruteur'
        OTHER = 'other', 'Autre'

    class Status(models.TextChoices):
        OPEN = 'open', 'Nouveau'
        IN_PROGRESS = 'in_progress', 'En cours'
        WAITING = 'waiting', 'En attente de l’utilisateur'
        RESOLVED = 'resolved', 'Résolu'

    reference = models.CharField(max_length=12, unique=True)
    user = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
                             related_name='tickets')
    name = models.CharField(max_length=160)
    email = models.EmailField()
    topic = models.CharField(max_length=10, choices=Topic.choices)
    subject = models.CharField(max_length=200, blank=True)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.OPEN, db_index=True)
    assigned_to = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
                                    related_name='+')
    resolved_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']
        indexes = [models.Index(fields=['status'], condition=~Q(status='resolved'), name='ticket_open')]


class TicketMessage(BaseModel):
    ticket = models.ForeignKey(SupportTicket, on_delete=models.CASCADE, related_name='messages')
    author = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
                               related_name='+')
    from_staff = models.BooleanField(default=False)
    body = models.TextField()
    attachment = models.ForeignKey('core.StoredFile', null=True, blank=True, on_delete=models.SET_NULL,
                                   related_name='+')

    class Meta:
        ordering = ['created_at']
