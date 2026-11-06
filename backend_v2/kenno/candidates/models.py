"""
Profil candidat : identité professionnelle, expériences, formation, compétences, préférences de carrière (qui
pilotent le matching), CV (importés, générés, ciblés), liens de partage, lettres, extractions de CV.
"""
import secrets

from django.conf import settings
from django.contrib.postgres.fields import ArrayField
from django.db import models
from django.db.models import Q

from kenno.catalog.constants import ContractType, EducationLevel, ExperienceLevel, LanguageLevel, WorkMode
from kenno.core.models import BaseModel


class CandidateProfile(BaseModel):
    class Situation(models.TextChoices):
        STUDENT = 'student', 'Étudiant(e)'
        JOB_SEEKER = 'job_seeker', 'En recherche d’emploi'
        EMPLOYED = 'employed', 'En poste'
        APPRENTICE = 'apprentice', 'En alternance'
        FREELANCE = 'freelance', 'Indépendant(e)'
        OTHER = 'other', 'Autre'

    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='candidate')
    headline = models.CharField(max_length=160, blank=True)          # « Assistante comptable »
    summary = models.TextField(blank=True)
    situation = models.CharField(max_length=12, choices=Situation.choices, blank=True)
    birth_date = models.DateField(null=True, blank=True)
    gender = models.CharField(max_length=20, blank=True)
    city = models.ForeignKey('catalog.City', null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    address = models.CharField(max_length=255, blank=True)
    country = models.CharField(max_length=2, blank=True)
    postal_code = models.CharField(max_length=24, blank=True)
    linkedin_url = models.URLField(blank=True)
    website_url = models.URLField(blank=True)
    experience_level = models.CharField(max_length=10, choices=ExperienceLevel.choices, blank=True)
    education_level = models.CharField(max_length=6, choices=EducationLevel.choices, blank=True)
    onboarding_completed_at = models.DateTimeField(null=True, blank=True)
    onboarding_skipped_at = models.DateTimeField(null=True, blank=True)
    completion = models.PositiveSmallIntegerField(default=0)        # recalculée à chaque modification

    def __str__(self):
        return f'Profil {self.user}'


class Experience(BaseModel):
    class EmploymentType(models.TextChoices):
        FULL_TIME = 'full_time', 'Temps plein'
        PART_TIME = 'part_time', 'Temps partiel'
        APPRENTICESHIP = 'apprenticeship', 'Alternance'
        INTERNSHIP = 'internship', 'Stage'
        FREELANCE = 'freelance', 'Freelance'
        TEMPORARY = 'temporary', 'Intérim / CDD'
        VOLUNTEER = 'volunteer', 'Bénévolat'

    profile = models.ForeignKey(CandidateProfile, on_delete=models.CASCADE, related_name='experiences')
    title = models.CharField(max_length=200)
    company = models.CharField(max_length=200, blank=True)
    occupation = models.ForeignKey('catalog.Occupation', null=True, blank=True, on_delete=models.SET_NULL,
                                   related_name='+')
    city = models.ForeignKey('catalog.City', null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    location = models.CharField(max_length=160, blank=True)          # libre (étranger, télétravail…)
    employment_type = models.CharField(max_length=14, choices=EmploymentType.choices, blank=True)
    start_date = models.DateField()                                  # mois de début (jour = 1)
    end_date = models.DateField(null=True, blank=True)
    current = models.BooleanField(default=False)
    description = models.TextField(blank=True)
    skills = models.ManyToManyField('catalog.Skill', blank=True, related_name='+')
    hidden = models.BooleanField(default=False)                      # masquée aux recruteurs
    order = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ['order', '-start_date']
        constraints = [models.CheckConstraint(
            condition=Q(end_date__isnull=True) | Q(end_date__gte=models.F('start_date')),
            name='experience_dates_ordered')]


class Education(BaseModel):
    profile = models.ForeignKey(CandidateProfile, on_delete=models.CASCADE, related_name='education')
    degree = models.CharField(max_length=200)
    level = models.CharField(max_length=6, choices=EducationLevel.choices, blank=True)
    school = models.CharField(max_length=200, blank=True)
    field = models.CharField(max_length=200, blank=True)
    city = models.ForeignKey('catalog.City', null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    location = models.CharField(max_length=160, blank=True)
    start_date = models.DateField(null=True, blank=True)
    end_date = models.DateField(null=True, blank=True)
    in_progress = models.BooleanField(default=False)
    description = models.TextField(blank=True)
    order = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ['order', '-end_date', '-start_date']


class CandidateSkill(BaseModel):
    class Source(models.TextChoices):
        MANUAL = 'manual', 'Ajoutée'
        CV = 'cv', 'Extraite du CV (confirmée)'
        ONBOARDING = 'onboarding', 'Onboarding'

    profile = models.ForeignKey(CandidateProfile, on_delete=models.CASCADE, related_name='skills')
    skill = models.ForeignKey('catalog.Skill', null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    name = models.CharField(max_length=255)                          # libellé (référentiel ou libre)
    kind = models.CharField(max_length=10)                           # tech / tool / soft / language / business
    level = models.PositiveSmallIntegerField(null=True, blank=True)  # 1–4 (hors langues)
    language_level = models.CharField(max_length=6, choices=LanguageLevel.choices, blank=True)
    source = models.CharField(max_length=10, choices=Source.choices, default=Source.MANUAL)
    order = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ['order', 'name']
        constraints = [
            models.UniqueConstraint(fields=['profile', 'skill'], condition=Q(skill__isnull=False),
                                    name='candidate_skill_once'),
            models.CheckConstraint(condition=Q(level__isnull=True) | Q(level__gte=1, level__lte=4),
                                   name='candidate_skill_level_1_4'),
        ]


class CareerPreferences(BaseModel):
    class Availability(models.TextChoices):
        NOW = 'now', 'Immédiatement'
        ONE_MONTH = 'one_month', 'Sous 1 mois'
        THREE_MONTHS = 'three_months', 'Sous 3 mois'
        DATE = 'date', 'À partir d’une date'
        NOT_LOOKING = 'not_looking', 'Pas en recherche active'

    class Mobility(models.TextChoices):
        CITY = 'city', 'Ma ville'
        RADIUS = 'radius', 'Dans un rayon'
        REGION = 'region', 'Ma région'
        FRANCE = 'france', 'Toute la France'
        INTERNATIONAL = 'international', 'International'

    profile = models.OneToOneField(CandidateProfile, on_delete=models.CASCADE, related_name='preferences')
    objectives = models.ManyToManyField('catalog.Objective', blank=True, related_name='+')
    occupations = models.ManyToManyField('catalog.Occupation', blank=True, related_name='+')
    domains = models.ManyToManyField('catalog.Domain', blank=True, related_name='+')
    keywords = ArrayField(models.CharField(max_length=80), default=list, blank=True)
    country = models.CharField(max_length=2, blank=True)
    city_text = models.CharField(max_length=160, blank=True)
    city = models.ForeignKey('catalog.City', null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    radius_km = models.PositiveSmallIntegerField(default=30)
    mobility = models.CharField(max_length=14, choices=Mobility.choices, default=Mobility.RADIUS)
    work_modes = ArrayField(models.CharField(max_length=8, choices=WorkMode.choices), default=list, blank=True)
    contract_types = ArrayField(models.CharField(max_length=16, choices=ContractType.choices), default=list,
                                blank=True)
    availability = models.CharField(max_length=14, choices=Availability.choices, blank=True)
    available_from = models.DateField(null=True, blank=True)
    salary_min = models.PositiveIntegerField(null=True, blank=True)      # brut annuel en euros
    dealbreakers = ArrayField(models.CharField(max_length=120), default=list, blank=True)


def _share_token():
    return secrets.token_urlsafe(24)


class CV(BaseModel):
    class Kind(models.TextChoices):
        UPLOADED = 'uploaded', 'Importé'
        GENERATED = 'generated', 'Généré depuis le profil'
        TARGETED = 'targeted', 'Ciblé pour une offre'

    class Template(models.TextChoices):
        CLASSIC = 'classic', 'Classique'
        MODERN = 'modern', 'Moderne'
        COMPACT = 'compact', 'Compact'
        INTERNATIONAL = 'international', 'International'

    profile = models.ForeignKey(CandidateProfile, on_delete=models.CASCADE, related_name='cvs')
    title = models.CharField(max_length=160)
    kind = models.CharField(max_length=10, choices=Kind.choices)
    file = models.ForeignKey('core.StoredFile', null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    template = models.CharField(max_length=14, choices=Template.choices, blank=True)
    language = models.CharField(max_length=5, default='fr')
    headline = models.CharField(max_length=160, blank=True)          # titre affiché sur le CV généré
    target_job = models.ForeignKey('jobs.Job', null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    summary = models.TextField(blank=True)                           # accroche propre à ce CV (CV ciblé)
    featured_skills = ArrayField(models.CharField(max_length=255), default=list, blank=True)
    is_main = models.BooleanField(default=False)
    text_content = models.TextField(blank=True)                      # texte extrait (recherche, matching)

    class Meta:
        ordering = ['-is_main', '-created_at']
        constraints = [models.UniqueConstraint(fields=['profile'], condition=Q(is_main=True), name='one_main_cv')]


class CVShareLink(BaseModel):
    cv = models.ForeignKey(CV, on_delete=models.CASCADE, related_name='share_links')
    token = models.CharField(max_length=64, unique=True, default=_share_token)
    expires_at = models.DateTimeField()
    revoked_at = models.DateTimeField(null=True, blank=True)
    views = models.PositiveIntegerField(default=0)


class CoverLetter(BaseModel):
    class Kind(models.TextChoices):
        MANUAL = 'manual', 'Rédigée'
        TEMPLATE = 'template', 'Depuis un modèle'
        ADAPTED = 'adapted', 'Adaptée à une offre'

    profile = models.ForeignKey(CandidateProfile, on_delete=models.CASCADE, related_name='letters')
    title = models.CharField(max_length=200)
    body = models.TextField()
    kind = models.CharField(max_length=10, choices=Kind.choices, default=Kind.MANUAL)
    target_job = models.ForeignKey('jobs.Job', null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    tags =ArrayField(models.CharField(max_length=40), default=list, blank=True)
    is_main = models.BooleanField(default=False)
    archived = models.BooleanField(default=False)

    class Meta:
        ordering = ['-is_main', '-updated_at']
        constraints = [models.UniqueConstraint(fields=['profile'], condition=Q(is_main=True),
                                               name='one_main_letter')]


class LetterTemplate(BaseModel):
    """Modèles de lettres proposés (rédigés par l'équipe Kenno, servis par l'API, éditables par l'admin)."""
    code = models.SlugField(max_length=60, unique=True)
    title = models.CharField(max_length=160)
    description = models.CharField(max_length=255, blank=True)
    body = models.TextField()     # variables : {prenom}, {nom}, {poste}, {entreprise}, {ville}
    tags = ArrayField(models.CharField(max_length=40), default=list, blank=True)
    language = models.CharField(max_length=5, default='fr')
    color = models.CharField(max_length=9, blank=True)
    tint = models.CharField(max_length=9, blank=True)
    order = models.PositiveSmallIntegerField(default=0)
    active = models.BooleanField(default=True)

    class Meta:
        ordering = ['order']


class CVExtraction(BaseModel):
    """
    Lecture d'un CV importé. Le résultat est une PROPOSITION : le candidat la relit et la corrige, puis la
    confirme ; seulement alors les données sont écrites dans son profil.
    """

    class Status(models.TextChoices):
        PENDING = 'pending', 'En cours'
        READY = 'ready', 'Prête à relire'
        FAILED = 'failed', 'Échec'
        CONFIRMED = 'confirmed', 'Confirmée'
        DISCARDED = 'discarded', 'Abandonnée'

    class Method(models.TextChoices):
        AI = 'ai', 'IA (DeepSeek)'
        HEURISTIC = 'heuristic', 'Lecture simple'
        OCR_AI = 'ocr_ai', 'OCR + IA'
        OCR_HEURISTIC = 'ocr_heuristic', 'OCR + lecture simple'

    profile = models.ForeignKey(CandidateProfile, on_delete=models.CASCADE, related_name='extractions')
    cv = models.ForeignKey(CV, null=True, blank=True, on_delete=models.SET_NULL, related_name='extractions')
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    method = models.CharField(max_length=14, choices=Method.choices, blank=True)
    result = models.JSONField(default=dict, blank=True)
    error = models.CharField(max_length=300, blank=True)
    confirmed_at = models.DateTimeField(null=True, blank=True)
