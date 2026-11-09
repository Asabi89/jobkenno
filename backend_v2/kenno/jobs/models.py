"""
Offres d'emploi : publiées par les entreprises inscrites ou importées des 18 fournisseurs, dédoublonnées,
modérées, géolocalisées et indexées en plein texte français. Signalements, favoris, vues.
"""
from django.conf import settings
from django.contrib.postgres.indexes import GinIndex
from django.contrib.postgres.search import SearchVectorField
from django.db import models
from django.db.models import Q

from kenno.catalog.constants import ContractType, EducationLevel, ExperienceLevel, WorkMode
from kenno.core.models import BaseModel


class Provider(BaseModel):
    """Fournisseur d'offres (API, flux RSS ou pages carrière d'entreprises)."""

    class Family(models.TextChoices):
        FRANCE = 'france', 'France'
        REMOTE = 'remote', 'Europe / télétravail'
        ATS = 'ats', "Pages carrière d'entreprises"

    code = models.SlugField(max_length=40, unique=True)
    name = models.CharField(max_length=80)
    family = models.CharField(max_length=10, choices=Family.choices)
    enabled = models.BooleanField(default=True)
    requires_key = models.BooleanField(default=False)
    sync_interval_minutes = models.PositiveIntegerField(default=360)
    attribution = models.CharField(max_length=200, blank=True)      # mention obligatoire (ex. RemoteOK)
    attribution_url = models.URLField(blank=True)
    config = models.JSONField(default=dict, blank=True)            # requêtes, catégories, pays…
    last_success_at = models.DateTimeField(null=True, blank=True)
    last_error = models.TextField(blank=True)

    def __str__(self):
        return self.name


class ProviderBoard(BaseModel):
    """Page carrière d'une entreprise chez un ATS (Greenhouse, Lever…) suivie par Kenno."""
    provider = models.ForeignKey(Provider, on_delete=models.CASCADE, related_name='boards')
    board = models.CharField(max_length=120)                       # identifiant de la page chez l'ATS
    company_name = models.CharField(max_length=160)
    company = models.ForeignKey('companies.Company', null=True, blank=True, on_delete=models.SET_NULL,
                                related_name='ats_boards')
    enabled = models.BooleanField(default=True)
    last_success_at = models.DateTimeField(null=True, blank=True)
    last_error = models.TextField(blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['provider', 'board'], name='provider_board_unique')]


class SyncRun(BaseModel):
    class Status(models.TextChoices):
        RUNNING = 'running', 'En cours'
        SUCCESS = 'success', 'Réussie'
        PARTIAL = 'partial', 'Partielle'
        ERROR = 'error', 'Erreur'
        SKIPPED = 'skipped', 'Non configuré'

    provider = models.ForeignKey(Provider, on_delete=models.CASCADE, related_name='runs')
    board = models.ForeignKey(ProviderBoard, null=True, blank=True, on_delete=models.SET_NULL, related_name='runs')
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.RUNNING)
    fetched = models.PositiveIntegerField(default=0)
    created = models.PositiveIntegerField(default=0)
    updated = models.PositiveIntegerField(default=0)
    duplicates = models.PositiveIntegerField(default=0)
    rejected = models.PositiveIntegerField(default=0)
    expired = models.PositiveIntegerField(default=0)
    error = models.TextField(blank=True)
    finished_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at']


class Job(BaseModel):
    class Status(models.TextChoices):
        DRAFT = 'draft', 'Brouillon'
        PENDING_REVIEW = 'pending_review', 'En modération'
        PUBLISHED = 'published', 'Publiée'
        PAUSED = 'paused', 'En pause'
        CLOSED = 'closed', 'Clôturée'
        EXPIRED = 'expired', 'Expirée'
        REJECTED = 'rejected', 'Refusée'
        ARCHIVED = 'archived', 'Archivée'

    class Visibility(models.TextChoices):
        PUBLIC = 'public', 'Publique (Kenno + page carrière)'
        CAREER_PAGE = 'career_page', 'Page carrière seulement'
        PRIVATE = 'private', 'Privée (lien direct)'

    class ApplyMethod(models.TextChoices):
        INTERNAL = 'internal', 'Candidature Kenno'
        EXTERNAL = 'external', 'Sur le site de l’entreprise'

    class SalaryPeriod(models.TextChoices):
        YEAR = 'year', 'par an'
        MONTH = 'month', 'par mois'
        HOUR = 'hour', 'de l’heure'

    class Schedule(models.TextChoices):
        FULL_TIME = 'full_time', 'Temps plein'
        PART_TIME = 'part_time', 'Temps partiel'

    company = models.ForeignKey('companies.Company', null=True, blank=True, on_delete=models.CASCADE,
                                related_name='jobs')
    external_company_name = models.CharField(max_length=200, blank=True)
    external_company_logo = models.URLField(max_length=500, blank=True)
    provider = models.ForeignKey(Provider, null=True, blank=True, on_delete=models.SET_NULL, related_name='jobs')
    board = models.ForeignKey(ProviderBoard, null=True, blank=True, on_delete=models.SET_NULL, related_name='jobs')
    external_id = models.CharField(max_length=200, blank=True)
    fingerprint = models.CharField(max_length=64, blank=True, db_index=True)
    canonical = models.ForeignKey('self', null=True, blank=True, on_delete=models.SET_NULL, related_name='duplicates')
    created_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
                                   related_name='+')

    title = models.CharField(max_length=200)
    summary = models.CharField(max_length=400, blank=True)
    description_html = models.TextField(blank=True)               # assaini (nh3)
    description_text = models.TextField(blank=True)
    missions = models.JSONField(default=list, blank=True)
    requirements = models.JSONField(default=list, blank=True)
    benefits = models.JSONField(default=list, blank=True)
    occupation = models.ForeignKey('catalog.Occupation', null=True, blank=True, on_delete=models.SET_NULL,
                                   related_name='jobs')
    contract_type = models.CharField(max_length=16, choices=ContractType.choices, blank=True, db_index=True)
    schedule = models.CharField(max_length=10, choices=Schedule.choices, blank=True)
    work_mode = models.CharField(max_length=8, choices=WorkMode.choices, blank=True, db_index=True)
    city = models.ForeignKey('catalog.City', null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    location_label = models.CharField(max_length=200, blank=True)
    country = models.CharField(max_length=2, blank=True, default='FR')   # vide = inconnu / télétravail mondial
    latitude = models.FloatField(null=True, blank=True)
    longitude = models.FloatField(null=True, blank=True)
    salary_min = models.PositiveIntegerField(null=True, blank=True)
    salary_max = models.PositiveIntegerField(null=True, blank=True)
    salary_period = models.CharField(max_length=5, choices=SalaryPeriod.choices, blank=True)
    salary_currency = models.CharField(max_length=3, default='EUR')
    salary_label = models.CharField(max_length=200, blank=True)    # libellé brut de la source
    experience_level = models.CharField(max_length=10, choices=ExperienceLevel.choices, blank=True)
    education_level = models.CharField(max_length=6, choices=EducationLevel.choices, blank=True)

    status = models.CharField(max_length=16, choices=Status.choices, default=Status.DRAFT, db_index=True)
    visibility = models.CharField(max_length=12, choices=Visibility.choices, default=Visibility.PUBLIC)
    apply_method = models.CharField(max_length=8, choices=ApplyMethod.choices, default=ApplyMethod.INTERNAL)
    apply_url = models.URLField(max_length=1000, blank=True)
    top = models.BooleanField(default=False)
    flag = models.CharField(max_length=12, default='ok')           # ok / reported / suspect
    moderation_note = models.TextField(blank=True)
    moderated_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
                                     related_name='+')
    moderated_at = models.DateTimeField(null=True, blank=True)
    published_at = models.DateTimeField(null=True, blank=True, db_index=True)
    expires_at = models.DateTimeField(null=True, blank=True)
    source_updated_at = models.DateTimeField(null=True, blank=True)
    last_seen_at = models.DateTimeField(null=True, blank=True)     # dernière fois vue chez la source
    search_vector = SearchVectorField(null=True, editable=False)
    views_count = models.PositiveIntegerField(default=0)

    class Meta:
        indexes = [
            GinIndex(fields=['search_vector'], name='job_search_gin'),
            GinIndex(fields=['title'], name='job_title_trgm', opclasses=['gin_trgm_ops']),
            models.Index(fields=['status', 'published_at']),
            models.Index(fields=['latitude', 'longitude']),
        ]
        constraints = [
            models.UniqueConstraint(fields=['provider', 'external_id'], condition=Q(provider__isnull=False),
                                    name='job_provider_external_unique'),
            models.CheckConstraint(condition=Q(company__isnull=False) | Q(provider__isnull=False),
                                   name='job_has_owner'),
        ]

    def __str__(self):
        return self.title

    @property
    def company_name(self):
        return self.company.name if self.company_id else self.external_company_name


class JobSkill(BaseModel):
    job = models.ForeignKey(Job, on_delete=models.CASCADE, related_name='skills')
    skill = models.ForeignKey('catalog.Skill', null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    label = models.CharField(max_length=255)
    required = models.BooleanField(default=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['job', 'label'], name='job_skill_unique')]


class JobQuestion(BaseModel):
    class Kind(models.TextChoices):
        TEXT = 'text', 'Texte'
        BOOLEAN = 'boolean', 'Oui / Non'
        CHOICE = 'choice', 'Choix'
        NUMBER = 'number', 'Nombre'

    job = models.ForeignKey(Job, on_delete=models.CASCADE, related_name='questions')
    label = models.CharField(max_length=300)
    kind = models.CharField(max_length=8, choices=Kind.choices, default=Kind.TEXT)
    choices = models.JSONField(default=list, blank=True)
    required = models.BooleanField(default=True)
    order = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ['order']


class JobReport(BaseModel):
    class Reason(models.TextChoices):
        SCAM = 'scam', 'Arnaque ou fraude'
        FAKE = 'fake', 'Offre fictive ou expirée'
        DISCRIMINATION = 'discrimination', 'Contenu discriminatoire'
        WRONG_INFO = 'wrong_info', 'Informations trompeuses'
        DUPLICATE = 'duplicate', 'Doublon'
        OTHER = 'other', 'Autre'

    class Status(models.TextChoices):
        OPEN = 'open', 'À traiter'
        RESOLVED = 'resolved', 'Traité'
        DISMISSED = 'dismissed', 'Rejeté'

    job = models.ForeignKey(Job, on_delete=models.CASCADE, related_name='reports')
    reporter = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='job_reports')
    reporter_role = models.CharField(max_length=12)
    reason = models.CharField(max_length=16, choices=Reason.choices)
    detail = models.TextField(blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.OPEN, db_index=True)
    handled_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
                                   related_name='+')
    handled_at = models.DateTimeField(null=True, blank=True)
    resolution_note = models.TextField(blank=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['job', 'reporter'], name='job_report_once')]


class SavedJob(BaseModel):
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='saved_jobs')
    job = models.ForeignKey(Job, on_delete=models.CASCADE, related_name='saved_by')
    archived = models.BooleanField(default=False)
    note = models.TextField(blank=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [models.UniqueConstraint(fields=['user', 'job'], name='saved_job_once')]


class JobView(BaseModel):
    """Vue d'une offre, une par visiteur et par jour (analytics recruteur et admin)."""
    job = models.ForeignKey(Job, on_delete=models.CASCADE, related_name='views')
    viewer_key = models.CharField(max_length=64)                  # id utilisateur ou empreinte anonyme
    day = models.DateField()

    class Meta:
        constraints = [models.UniqueConstraint(fields=['job', 'viewer_key', 'day'], name='job_view_once_a_day')]
