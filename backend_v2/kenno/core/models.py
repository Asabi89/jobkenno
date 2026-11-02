"""Socle : modèle de base, file de tâches, fichiers privés, journal d'audit."""
import uuid

from django.conf import settings
from django.db import models


def private_storage():
    from .files import private_storage as storage
    return storage


class BaseModel(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class OutboxTask(BaseModel):
    """
    Boîte d'envoi transactionnelle : une tâche Celery est d'abord écrite ici, dans la même transaction que
    l'action métier, puis publiée vers Redis après commit. Si Redis est indisponible, `relay_outbox`
    (Celery Beat) la republie : aucune tâche n'est perdue, aucune n'existe si l'action a échoué.
    """

    class Status(models.TextChoices):
        PENDING = 'pending', 'À publier'
        SENT = 'sent', 'Publiée'
        FAILED = 'failed', 'Publication impossible'

    task = models.CharField(max_length=200)
    kwargs = models.JSONField(default=dict, blank=True)
    queue = models.CharField(max_length=20, blank=True)
    eta = models.DateTimeField(null=True, blank=True)
    status = models.CharField(max_length=8, choices=Status.choices, default=Status.PENDING, db_index=True)
    attempts = models.PositiveSmallIntegerField(default=0)
    last_error = models.TextField(blank=True)
    sent_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        indexes = [models.Index(fields=['status', 'created_at'])]


class StoredFile(BaseModel):
    """Fichier privé : jamais servi directement, seulement via une URL signée expirante."""

    class Purpose(models.TextChoices):
        AVATAR = 'avatar', 'Photo de profil'
        CV = 'cv', 'CV'
        GENERATED_CV = 'generated_cv', 'CV généré'
        ATTACHMENT = 'attachment', 'Pièce jointe'
        MESSAGE = 'message', 'Pièce jointe de message'
        LOGO = 'logo', "Logo d'entreprise"
        BANNER = 'banner', 'Bannière'
        COMPANY_PHOTO = 'company_photo', "Photo d'entreprise"
        OFFER_PDF = 'offer_pdf', "Promesse d'embauche"
        HIRE_DOCUMENT = 'hire_document', "Document d'embauche"
        VERIFICATION = 'verification', 'Document de vérification'
        EXPORT = 'export', 'Export de données'
        IMPORT = 'import', 'Import'

    owner = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
                              related_name='files')
    purpose = models.CharField(max_length=20, choices=Purpose.choices)
    file = models.FileField(upload_to='%Y/%m/', storage=private_storage)
    original_name = models.CharField(max_length=255)
    mime_type = models.CharField(max_length=120)
    size = models.PositiveIntegerField()
    sha256 = models.CharField(max_length=64, db_index=True)
    # Fichier public (logo, bannière, photos d'entreprise) : URL signée longue durée.
    public = models.BooleanField(default=False)

    def __str__(self):
        return self.original_name


class AuditEntry(BaseModel):
    """Journal d'audit immuable (décisions admin, exports, actions sensibles)."""
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
                              related_name='audit_entries')
    actor_email = models.EmailField(blank=True)
    action = models.CharField(max_length=80, db_index=True)
    target_type = models.CharField(max_length=40, blank=True)
    target_id = models.CharField(max_length=64, blank=True, db_index=True)
    reason = models.TextField(blank=True)
    data = models.JSONField(default=dict, blank=True)
    ip_address = models.GenericIPAddressField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise RuntimeError("Le journal d'audit est immuable.")
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise RuntimeError("Le journal d'audit est immuable.")
