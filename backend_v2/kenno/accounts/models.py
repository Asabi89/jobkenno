"""Comptes : utilisateur (identifiant = e-mail), codes e-mail, comptes OAuth, réglages, appareils, consentements."""
from django.conf import settings
from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.contrib.auth.models import PermissionsMixin
from django.db import models
from django.db.models.functions import Lower

from kenno.core.models import BaseModel


class UserManager(BaseUserManager):
    use_in_migrations = True

    def _create(self, email, password, **extra):
        if not email:
            raise ValueError('E-mail obligatoire.')
        user = self.model(email=self.normalize_email(email).lower(), **extra)
        if password:
            user.set_password(password)
        else:
            user.set_unusable_password()
        user.save(using=self._db)
        return user

    def create_user(self, email, password=None, **extra):
        extra.setdefault('role', User.Role.CANDIDATE)
        return self._create(email, password, **extra)

    def create_superuser(self, email, password=None, **extra):
        extra.update(role=User.Role.ADMIN, is_staff=True, is_superuser=True)
        return self._create(email, password, **extra)

    def get_by_natural_key(self, email):
        return self.get(email__iexact=email)


class User(AbstractBaseUser, PermissionsMixin, BaseModel):
    class Role(models.TextChoices):
        CANDIDATE = 'candidate', 'Candidat'
        RECRUITER = 'recruiter', 'Recruteur'
        ADMIN = 'admin', 'Administrateur'

    class Status(models.TextChoices):
        ACTIVE = 'active', 'Actif'
        SUSPENDED = 'suspended', 'Suspendu'
        DELETION_PENDING = 'deletion_pending', 'Suppression demandée'
        DELETED = 'deleted', 'Supprimé'

    email = models.EmailField(max_length=254, unique=True)   # toujours stocké en minuscules
    first_name = models.CharField(max_length=80, blank=True)
    last_name = models.CharField(max_length=80, blank=True)
    phone = models.CharField(max_length=30, blank=True)
    avatar = models.ForeignKey('core.StoredFile', null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    role = models.CharField(max_length=12, choices=Role.choices, default=Role.CANDIDATE, db_index=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.ACTIVE, db_index=True)
    email_verified_at = models.DateTimeField(null=True, blank=True)
    locale = models.CharField(max_length=5, default='fr')
    is_staff = models.BooleanField(default=False)
    mfa_secret = models.CharField(max_length=64, blank=True)
    mfa_enabled = models.BooleanField(default=False)
    deletion_requested_at = models.DateTimeField(null=True, blank=True)
    deleted_at = models.DateTimeField(null=True, blank=True)
    suspended_reason = models.TextField(blank=True)

    objects = UserManager()
    USERNAME_FIELD = 'email'
    EMAIL_FIELD = 'email'
    REQUIRED_FIELDS = []

    class Meta:
        constraints = [models.UniqueConstraint(Lower('email'), name='user_email_ci_unique')]

    def __str__(self):
        return self.email

    @property
    def full_name(self):
        return f'{self.first_name} {self.last_name}'.strip()

    @property
    def is_active(self):
        return self.status in (self.Status.ACTIVE, self.Status.DELETION_PENDING)

    @property
    def email_verified(self):
        return self.email_verified_at is not None


class EmailCode(BaseModel):
    """Code à 6 chiffres envoyé par e-mail (haché, expirant, tentatives limitées)."""

    class Purpose(models.TextChoices):
        VERIFY = 'verify', "Vérification de l'adresse"
        RESET = 'reset', 'Réinitialisation du mot de passe'
        DELETE = 'delete', 'Suppression du compte'
        EMAIL = 'email', 'Changement d’adresse e-mail'

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='email_codes')
    purpose = models.CharField(max_length=10, choices=Purpose.choices)
    code_hash = models.CharField(max_length=128)
    expires_at = models.DateTimeField()
    attempts = models.PositiveSmallIntegerField(default=0)
    used_at = models.DateTimeField(null=True, blank=True)
    target = models.EmailField(blank=True)        # nouvelle adresse (changement d'e-mail)

    class Meta:
        indexes = [models.Index(fields=['user', 'purpose', 'used_at'])]


class SocialAccount(BaseModel):
    """Compte de connexion externe, lié après vérification du jeton par le serveur."""

    class Provider(models.TextChoices):
        GOOGLE = 'google', 'Google'
        APPLE = 'apple', 'Apple'
        LINKEDIN = 'linkedin', 'LinkedIn'
        MICROSOFT = 'microsoft', 'Microsoft'

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='social_accounts')
    provider = models.CharField(max_length=10, choices=Provider.choices)
    subject = models.CharField(max_length=255)
    email = models.EmailField(blank=True)
    last_login_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['provider', 'subject'], name='social_provider_subject')]


NOTIFICATION_TYPES = ('application', 'interview', 'offer', 'message', 'job_alert', 'tips', 'team', 'system')
CHANNELS = ('in_app', 'push', 'email')


def default_notification_prefs():
    prefs = {t: {'in_app': True, 'push': True, 'email': True} for t in NOTIFICATION_TYPES}
    prefs['tips'] = {'in_app': True, 'push': False, 'email': False}
    return prefs


class UserSettings(BaseModel):
    """Réglages de l'utilisateur. Les envois de notifications respectent `notifications[type][canal]`."""

    class Theme(models.TextChoices):
        LIGHT = 'light', 'Clair'
        DARK = 'dark', 'Sombre'
        SYSTEM = 'system', 'Système'

    class Visibility(models.TextChoices):
        PUBLIC = 'public', 'Visible des recruteurs'
        APPLICATIONS_ONLY = 'applications_only', 'Seulement pour mes candidatures'
        HIDDEN = 'hidden', 'Invisible'

    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='settings')
    notifications = models.JSONField(default=default_notification_prefs)
    quiet_hours_start = models.TimeField(null=True, blank=True)
    quiet_hours_end = models.TimeField(null=True, blank=True)
    theme = models.CharField(max_length=6, choices=Theme.choices, default=Theme.SYSTEM)
    language = models.CharField(max_length=5, default='fr')
    profile_visibility = models.CharField(max_length=20, choices=Visibility.choices,
                                          default=Visibility.APPLICATIONS_ONLY)

    def wants(self, type_, channel):
        return bool(self.notifications.get(type_, {}).get(channel, True))


class DeviceToken(BaseModel):
    """Jeton de notification push (Expo) d'un appareil."""
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='devices')
    token = models.CharField(max_length=255, unique=True)
    platform = models.CharField(max_length=10, blank=True)   # ios / android / web
    last_seen_at = models.DateTimeField(auto_now=True)


class LegalAcceptance(BaseModel):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='legal_acceptances')
    document = models.CharField(max_length=40)        # ex. « conditions », « confidentialite »
    version = models.CharField(max_length=20)
    ip_address = models.GenericIPAddressField(null=True, blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['user', 'document', 'version'], name='legal_once')]
