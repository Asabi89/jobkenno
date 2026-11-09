"""
Entreprises recruteuses (« Company » côté candidat, « Organization » côté recruteur / admin) :
profil public et page carrière, équipe et invitations, réglages ATS, avis, suivis et masquages.
"""
from django.conf import settings
from django.db import models
from django.db.models import Q
from django.db.models.functions import Lower

from kenno.core.models import BaseModel


class Company(BaseModel):
    class Status(models.TextChoices):
        PENDING = 'pending', 'En attente de vérification'
        CHANGES_REQUESTED = 'changes_requested', 'Corrections demandées'
        VERIFIED = 'verified', 'Vérifiée'
        SUSPENDED = 'suspended', 'Suspendue'
        DELETED = 'deleted', 'Supprimée'

    class Size(models.TextChoices):
        S1 = '1-10', '1 à 10'
        S11 = '11-50', '11 à 50'
        S51 = '51-200', '51 à 200'
        S201 = '201-500', '201 à 500'
        S501 = '501-1000', '501 à 1 000'
        S1000 = '1000+', 'Plus de 1 000'

    name = models.CharField(max_length=160)
    slug = models.SlugField(max_length=180, unique=True)
    siren = models.CharField(max_length=9, blank=True, db_index=True)
    siret = models.CharField(max_length=14, blank=True, db_index=True)
    email_domain = models.CharField(max_length=160, blank=True)
    phone = models.CharField(max_length=30, blank=True)
    website = models.URLField(blank=True)
    industry = models.CharField(max_length=120, blank=True)
    size = models.CharField(max_length=10, choices=Size.choices, blank=True)
    city = models.ForeignKey('catalog.City', null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    address = models.CharField(max_length=255, blank=True)
    description = models.TextField(blank=True)
    logo = models.ForeignKey('core.StoredFile', null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    cover = models.ForeignKey('core.StoredFile', null=True, blank=True, on_delete=models.SET_NULL, related_name='+')
    verification_document = models.ForeignKey('core.StoredFile', null=True, blank=True, on_delete=models.SET_NULL,
                                              related_name='+')
    attested_at = models.DateTimeField(null=True, blank=True)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING, db_index=True)
    status_reason = models.TextField(blank=True)
    verified_at = models.DateTimeField(null=True, blank=True)
    # Page carrière (branding)
    career_color = models.CharField(max_length=9, default='#FECE1D')
    career_font = models.CharField(max_length=40, blank=True)
    career_heading = models.CharField(max_length=200, blank=True)
    career_intro = models.TextField(blank=True)
    career_banner = models.ForeignKey('core.StoredFile', null=True, blank=True, on_delete=models.SET_NULL,
                                      related_name='+')
    # Note publique calculée depuis les avis visibles (null si aucun avis).
    rating = models.DecimalField(max_digits=2, decimal_places=1, null=True, blank=True)
    reviews_count = models.PositiveIntegerField(default=0)

    class Meta:
        verbose_name_plural = 'companies'

    def __str__(self):
        return self.name

    @property
    def is_public(self):
        return self.status == self.Status.VERIFIED


class CompanyPhoto(BaseModel):
    company = models.ForeignKey(Company, on_delete=models.CASCADE, related_name='photos')
    file = models.ForeignKey('core.StoredFile', on_delete=models.CASCADE, related_name='+')
    caption = models.CharField(max_length=200, blank=True)
    order = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ['order', 'created_at']


class Membership(BaseModel):
    """Appartenance d'un recruteur à une entreprise. Les droits dépendent du rôle (cf. permissions)."""

    class Role(models.TextChoices):
        OWNER = 'owner', 'Propriétaire'
        ADMIN = 'admin', 'Administrateur'
        RECRUITER = 'recruiter', 'Recruteur'
        HIRING_MANAGER = 'hiring_manager', 'Manager recruteur'
        INTERVIEWER = 'interviewer', 'Évaluateur'
        VIEWER = 'viewer', 'Lecteur'

    class Status(models.TextChoices):
        ACTIVE = 'active', 'Actif'
        DISABLED = 'disabled', 'Désactivé'

    company = models.ForeignKey(Company, on_delete=models.CASCADE, related_name='memberships')
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='memberships')
    role = models.CharField(max_length=20, choices=Role.choices, default=Role.RECRUITER)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.ACTIVE)
    title = models.CharField(max_length=120, blank=True)   # intitulé de poste affiché aux candidats

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['company', 'user'], name='membership_unique'),
            # Un recruteur appartient à une seule entreprise active.
            models.UniqueConstraint(fields=['user'], condition=Q(status='active'), name='membership_one_active'),
        ]


class Invitation(BaseModel):
    """Invitation d'équipe : lien e-mail à usage unique (seul le hash du jeton est stocké)."""

    class Status(models.TextChoices):
        PENDING = 'pending', 'En attente'
        ACCEPTED = 'accepted', 'Acceptée'
        REVOKED = 'revoked', 'Révoquée'
        EXPIRED = 'expired', 'Expirée'

    company = models.ForeignKey(Company, on_delete=models.CASCADE, related_name='invitations')
    email = models.EmailField()
    role = models.CharField(max_length=20, choices=Membership.Role.choices, default=Membership.Role.RECRUITER)
    token_hash = models.CharField(max_length=64, unique=True)
    invited_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name='+')
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    expires_at = models.DateTimeField()
    accepted_at = models.DateTimeField(null=True, blank=True)
    accepted_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
                                    related_name='+')
    last_sent_at = models.DateTimeField()

    class Meta:
        constraints = [models.UniqueConstraint(Lower('email'), 'company', condition=Q(status='pending'),
                                               name='invitation_one_pending')]


class RecruiterSettings(BaseModel):
    """Réglages ATS de l'entreprise (automatisations réellement appliquées)."""
    company = models.OneToOneField(Company, on_delete=models.CASCADE, related_name='ats_settings')
    auto_reply_enabled = models.BooleanField(default=True)
    auto_reply_template = models.TextField(default=(
        'Bonjour {prenom},\n\nNous avons bien reçu votre candidature au poste « {poste} » et vous en '
        'remercions. Notre équipe l’étudie et reviendra vers vous rapidement.\n\nL’équipe {entreprise}'))
    interview_reminders_enabled = models.BooleanField(default=True)
    stale_application_days = models.PositiveSmallIntegerField(default=7)   # alerte « candidatures sans réponse »


class TeamActivity(BaseModel):
    company = models.ForeignKey(Company, on_delete=models.CASCADE, related_name='team_activity')
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, on_delete=models.SET_NULL, related_name='+')
    action = models.CharField(max_length=60)
    detail = models.CharField(max_length=300, blank=True)

    class Meta:
        ordering = ['-created_at']


class CompanyReview(BaseModel):
    class Status(models.TextChoices):
        VISIBLE = 'visible', 'Visible'
        HIDDEN = 'hidden', 'Masqué par la modération'

    company = models.ForeignKey(Company, on_delete=models.CASCADE, related_name='reviews')
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='company_reviews')
    stars = models.PositiveSmallIntegerField()
    title = models.CharField(max_length=160, blank=True)
    body = models.TextField(blank=True)
    role = models.CharField(max_length=160, blank=True)
    tags = models.JSONField(default=list, blank=True)
    verified_applicant = models.BooleanField(default=False)
    status = models.CharField(max_length=8, choices=Status.choices, default=Status.VISIBLE)
    moderation_reason = models.TextField(blank=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [
            models.UniqueConstraint(fields=['company', 'author'], name='review_once'),
            models.CheckConstraint(condition=Q(stars__gte=1, stars__lte=5), name='review_stars_1_5'),
        ]


class CompanyRelation(BaseModel):
    """Entreprise suivie ou masquée par un candidat : inscrite (`company`) ou nom d'une offre importée."""

    class Kind(models.TextChoices):
        FOLLOW = 'follow', 'Suivie'
        HIDE = 'hide', 'Masquée'

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='company_relations')
    kind = models.CharField(max_length=6, choices=Kind.choices)
    company = models.ForeignKey(Company, null=True, blank=True, on_delete=models.CASCADE, related_name='relations')
    external_name = models.CharField(max_length=200, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['user', 'kind', 'company'], condition=Q(company__isnull=False),
                                    name='relation_company_once'),
            models.UniqueConstraint(Lower('external_name'), 'user', 'kind', condition=Q(company__isnull=True),
                                    name='relation_external_once'),
            models.CheckConstraint(condition=Q(company__isnull=False) | ~Q(external_name=''),
                                   name='relation_has_target'),
        ]


class TalentPoolEntry(BaseModel):
    """Vivier de talents : candidats sourcés par l'entreprise (ajout manuel ou import CSV), hors candidature."""

    class Source(models.TextChoices):
        MANUAL = 'manual', 'Ajout manuel'
        CSV = 'csv', 'Import CSV'
        APPLICATION = 'application', 'Issu d’une candidature'

    company = models.ForeignKey('Company', on_delete=models.CASCADE, related_name='talent_pool')
    full_name = models.CharField(max_length=160)
    email = models.EmailField(blank=True)
    headline = models.CharField(max_length=200, blank=True)
    location = models.CharField(max_length=160, blank=True)
    skills = models.JSONField(default=list, blank=True)
    source = models.CharField(max_length=12, choices=Source.choices, default=Source.MANUAL)
    notes = models.TextField(blank=True)
    added_by = models.ForeignKey(settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.SET_NULL,
                                 related_name='+')

    class Meta:
        ordering = ['-created_at']
        constraints = [
            models.UniqueConstraint(Lower('email'), 'company', name='talentpool_email_once',
                                    condition=~Q(email='')),
        ]
