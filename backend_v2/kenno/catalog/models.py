"""
Référentiels réels (jamais inventés) : compétences + synonymes, métiers (ROME / ESCO) + synonymes, domaines,
objectifs, communes françaises géolocalisées. Chargés par commandes d'import depuis des sources publiques.
"""
from django.contrib.postgres.indexes import GinIndex
from django.db import models
from django.db.models.functions import Lower

from kenno.core.models import BaseModel


def normalize(text):
    """Clé de comparaison : minuscules, sans accents ni ponctuation (« React.js » → « reactjs »)."""
    import re
    import unicodedata
    text = unicodedata.normalize('NFKD', str(text)).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9+#]', '', text)


class Domain(BaseModel):
    code = models.SlugField(max_length=60, unique=True)
    label = models.CharField(max_length=120)
    icon = models.CharField(max_length=40, blank=True)
    order = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ['order', 'label']

    def __str__(self):
        return self.label


class Objective(BaseModel):
    """Objectif de recherche (alternance, stage, CDI…) : relié aux types de contrat qu'il implique."""
    code = models.SlugField(max_length=40, unique=True)
    label = models.CharField(max_length=80)
    description = models.CharField(max_length=200, blank=True)
    contract_types = models.JSONField(default=list, blank=True)
    order = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ['order']


class Occupation(BaseModel):
    """Métier (code ROME ou URI ESCO), rattaché à un domaine."""
    code = models.CharField(max_length=80, unique=True)
    label = models.CharField(max_length=200)
    domain = models.ForeignKey(Domain, null=True, blank=True, on_delete=models.SET_NULL, related_name='occupations')
    subdomain = models.CharField(max_length=200, blank=True)
    definition = models.TextField(blank=True)
    source = models.CharField(max_length=10, default='rome')
    key = models.CharField(max_length=200, db_index=True)

    class Meta:
        indexes = [GinIndex(fields=['label'], name='occupation_label_trgm', opclasses=['gin_trgm_ops'])]

    def save(self, *args, **kwargs):
        self.key = normalize(self.label)
        super().save(*args, **kwargs)

    def __str__(self):
        return self.label


class OccupationAlias(BaseModel):
    occupation = models.ForeignKey(Occupation, on_delete=models.CASCADE, related_name='aliases')
    label = models.CharField(max_length=200)
    key = models.CharField(max_length=200, db_index=True)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['occupation', 'key'], name='occupation_alias_unique')]
        indexes = [GinIndex(fields=['label'], name='occupation_alias_trgm', opclasses=['gin_trgm_ops'])]

    def save(self, *args, **kwargs):
        self.key = normalize(self.label)
        super().save(*args, **kwargs)


class Skill(BaseModel):
    class Kind(models.TextChoices):
        TECH = 'tech', 'Technique'
        TOOL = 'tool', 'Outil / logiciel'
        SOFT = 'soft', 'Savoir-être'
        LANGUAGE = 'language', 'Langue'
        BUSINESS = 'business', 'Métier'

    name = models.CharField(max_length=255)
    key = models.CharField(max_length=255, unique=True)
    kind = models.CharField(max_length=10, choices=Kind.choices, db_index=True)
    category = models.CharField(max_length=80, blank=True)
    popular = models.BooleanField(default=False)
    logo_path = models.CharField(max_length=200, blank=True)   # chemin dans /static/tech_logos
    source = models.CharField(max_length=10, default='kenno')  # kenno / esco / iso
    usage_count = models.PositiveIntegerField(default=0)        # nb d'offres qui la demandent (mis à jour)

    class Meta:
        indexes = [GinIndex(fields=['name'], name='skill_name_trgm', opclasses=['gin_trgm_ops'])]

    def save(self, *args, **kwargs):
        self.key = normalize(self.name)
        super().save(*args, **kwargs)

    def __str__(self):
        return self.name


class SkillAlias(BaseModel):
    """Synonymes : « React.js », « ReactJS » → React ; « comptabilité générale » → Comptabilité."""
    skill = models.ForeignKey(Skill, on_delete=models.CASCADE, related_name='aliases')
    label = models.CharField(max_length=255)
    key = models.CharField(max_length=255, unique=True)

    def save(self, *args, **kwargs):
        self.key = normalize(self.label)
        super().save(*args, **kwargs)


class OccupationSkill(BaseModel):
    """Compétences typiques d'un métier (fiche ROME) : base du matching quand une offre en liste peu."""

    class Kind(models.TextChoices):
        KNOWLEDGE = 'knowledge', 'Savoir'
        KNOW_HOW = 'know_how', 'Savoir-faire'
        SOFT = 'soft', 'Savoir-être'

    occupation = models.ForeignKey(Occupation, on_delete=models.CASCADE, related_name='typical_skills')
    skill = models.ForeignKey(Skill, null=True, blank=True, on_delete=models.CASCADE, related_name='occupations')
    label = models.CharField(max_length=300)
    kind = models.CharField(max_length=10, choices=Kind.choices)
    core = models.BooleanField(default=False)   # « cœur de métier » dans la fiche ROME

    class Meta:
        constraints = [models.UniqueConstraint(fields=['occupation', 'label'], name='occupation_skill_unique')]


class City(BaseModel):
    """Commune française (geo.api.gouv.fr) : base de l'autocomplétion et du calcul de rayon."""
    insee = models.CharField(max_length=5, unique=True)
    name = models.CharField(max_length=120)
    postal_codes = models.JSONField(default=list)
    department = models.CharField(max_length=3, db_index=True)
    region = models.CharField(max_length=3, blank=True)
    latitude = models.FloatField(null=True, blank=True)
    longitude = models.FloatField(null=True, blank=True)
    population = models.PositiveIntegerField(default=0)
    key = models.CharField(max_length=120, db_index=True)

    class Meta:
        verbose_name_plural = 'cities'
        indexes = [GinIndex(fields=['name'], name='city_name_trgm', opclasses=['gin_trgm_ops'])]

    def save(self, *args, **kwargs):
        self.key = normalize(self.name)
        super().save(*args, **kwargs)

    def __str__(self):
        return f'{self.name} ({self.department})'
