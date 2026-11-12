"""
Messagerie candidat ↔ entreprise. Une conversation par candidature (ou une conversation directe sans candidature,
lancée par un recruteur depuis le vivier). Côté entreprise, la conversation est partagée par l'équipe.
"""
from django.conf import settings
from django.db import models
from django.db.models import Q

from kenno.core.models import BaseModel


class Side(models.TextChoices):
    CANDIDATE = 'candidate', 'Candidat'
    RECRUITER = 'recruiter', 'Entreprise'
    SYSTEM = 'system', 'Kenno'


class Conversation(BaseModel):
    company = models.ForeignKey('companies.Company', on_delete=models.CASCADE, related_name='conversations')
    candidate = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='conversations')
    application = models.OneToOneField('applications.Application', null=True, blank=True,
                                       on_delete=models.SET_NULL, related_name='conversation')
    job = models.ForeignKey('jobs.Job', null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    last_message_at = models.DateTimeField(null=True, blank=True, db_index=True)
    last_message_preview = models.CharField(max_length=200, blank=True)
    candidate_read_at = models.DateTimeField(null=True, blank=True)
    recruiter_read_at = models.DateTimeField(null=True, blank=True)
    candidate_archived = models.BooleanField(default=False)
    candidate_muted = models.BooleanField(default=False)
    recruiter_archived = models.BooleanField(default=False)
    recruiter_muted = models.BooleanField(default=False)
    closed = models.BooleanField(default=False)          # plus de réponse possible (candidat a bloqué / signalé)

    class Meta:
        ordering = ['-last_message_at']
        constraints = [models.UniqueConstraint(fields=['company', 'candidate'], condition=Q(application__isnull=True),
                                               name='conversation_direct_once')]


class Message(BaseModel):
    class Kind(models.TextChoices):
        TEXT = 'text', 'Message'
        SYSTEM = 'system', 'Évènement'
        AUTO_REPLY = 'auto_reply', 'Accusé de réception'
        INTERVIEW = 'interview', 'Entretien'
        OFFER = 'offer', "Offre d'embauche"

    conversation = models.ForeignKey(Conversation, on_delete=models.CASCADE, related_name='messages')
    author = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
                               related_name='+')
    side = models.CharField(max_length=10, choices=Side.choices)
    kind = models.CharField(max_length=10, choices=Kind.choices, default=Kind.TEXT)
    body = models.TextField(blank=True)
    attachment = models.ForeignKey('core.StoredFile', null=True, blank=True, on_delete=models.SET_NULL,
                                   related_name='+')
    data = models.JSONField(default=dict, blank=True)    # ex. {interview_id}, {offer_id}

    class Meta:
        ordering = ['created_at']
        indexes = [models.Index(fields=['conversation', 'created_at'], name='message_conv_time')]


class ConversationReport(BaseModel):
    class Status(models.TextChoices):
        OPEN = 'open', 'À traiter'
        RESOLVED = 'resolved', 'Traité'
        DISMISSED = 'dismissed', 'Rejeté'

    conversation = models.ForeignKey(Conversation, on_delete=models.CASCADE, related_name='reports')
    reporter = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='+')
    reason = models.CharField(max_length=30)
    detail = models.TextField(blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.OPEN, db_index=True)
    handled_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
                                   related_name='+')
    handled_at = models.DateTimeField(null=True, blank=True)
