"""
Comptes connectés du candidat (outils) : Gmail, Outlook, LinkedIn.

- Gmail / Outlook : lecture des e-mails reçus des entreprises auxquelles il a postulé (rattachés à la
  candidature, jamais de changement de statut automatique) et ajout des entretiens confirmés à son agenda.
- LinkedIn : l'API ouverte ne donne que l'identité (nom, e-mail, photo) ; c'est tout ce qui est importé.
Les jetons sont chiffrés en base ; la déconnexion les révoque chez le fournisseur et les efface.
"""
from django.conf import settings
from django.db import models

from kenno.core.models import BaseModel


class ConnectedAccount(BaseModel):
    class Provider(models.TextChoices):
        GMAIL = 'gmail', 'Gmail et Google Agenda'
        OUTLOOK = 'outlook', 'Outlook'
        LINKEDIN = 'linkedin', 'LinkedIn'

    class Status(models.TextChoices):
        ACTIVE = 'active', 'Connecté'
        ERROR = 'error', 'À reconnecter'

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='connected_accounts')
    provider = models.CharField(max_length=10, choices=Provider.choices)
    email = models.EmailField(blank=True)
    scopes = models.JSONField(default=list, blank=True)
    access_token = models.TextField(blank=True)        # chiffré
    refresh_token = models.TextField(blank=True)       # chiffré
    expires_at = models.DateTimeField(null=True, blank=True)
    status = models.CharField(max_length=8, choices=Status.choices, default=Status.ACTIVE)
    last_error = models.CharField(max_length=300, blank=True)
    last_sync_at = models.DateTimeField(null=True, blank=True)
    sync_mail = models.BooleanField(default=True)
    sync_calendar = models.BooleanField(default=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['user', 'provider'], name='connected_account_once')]


class ImportedEmail(BaseModel):
    """E-mail d'une entreprise rattaché à une candidature (l'identifiant évite les doublons)."""
    account = models.ForeignKey(ConnectedAccount, on_delete=models.CASCADE, related_name='emails')
    external_id = models.CharField(max_length=255)
    application = models.ForeignKey('applications.Application', on_delete=models.CASCADE, related_name='emails')
    sender = models.CharField(max_length=255)
    subject = models.CharField(max_length=300, blank=True)
    snippet = models.TextField(blank=True)
    received_at = models.DateTimeField()
    hint = models.CharField(max_length=12, blank=True)    # interview / rejection / offer (indice, pas une décision)

    class Meta:
        ordering = ['-received_at']
        constraints = [models.UniqueConstraint(fields=['account', 'external_id'], name='imported_email_once')]


class CalendarEvent(BaseModel):
    """Entretien ajouté à l'agenda connecté (pour le mettre à jour ou le retirer ensuite)."""
    account = models.ForeignKey(ConnectedAccount, on_delete=models.CASCADE, related_name='events')
    interview = models.ForeignKey('applications.Interview', on_delete=models.CASCADE, related_name='calendar_events')
    external_id = models.CharField(max_length=255)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['account', 'interview'], name='calendar_event_once')]
