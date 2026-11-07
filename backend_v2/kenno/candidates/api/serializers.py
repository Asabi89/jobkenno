"""Contrats de l'API candidat. Écriture stricte : un champ inconnu est refusé."""
from datetime import date

from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from kenno.catalog.constants import ContractType, WorkMode
from kenno.catalog.models import City, Domain, Objective, Occupation, Skill
from kenno.core import files
from kenno.core.api.serializers import StrictModelSerializer, StrictSerializer

from ..models import (CV, CandidateProfile, CandidateSkill, CareerPreferences, CoverLetter, CVExtraction, CVShareLink,
                      Education, Experience, LetterTemplate)


@extend_schema_field({'type': 'string', 'pattern': r'^\d{4}(-\d{2})?$', 'example': '2021-09', 'nullable': True})
class MonthField(serializers.Field):
    """Mois « AAAA-MM » (ou « AAAA ») ↔ date du 1er du mois."""

    def to_representation(self, value):
        return value.strftime('%Y-%m') if value else None

    def to_internal_value(self, data):
        if data in (None, ''):
            return None
        try:
            parts = [int(p) for p in str(data).split('-')[:2]]
            d = date(parts[0], parts[1] if len(parts) > 1 else 1, 1)
        except (ValueError, IndexError):
            raise serializers.ValidationError('Format attendu : AAAA-MM.')
        if not 1950 <= d.year <= date.today().year + 6:
            raise serializers.ValidationError('Année hors limites.')
        return d


@extend_schema_field({'type': 'object', 'nullable': True, 'properties': {'insee': {'type': 'string'}, 'name': {'type': 'string', 'readOnly': True}, 'department': {'type': 'string', 'readOnly': True}}, 'description': "Écriture : code INSEE (chaîne) ou {insee}."})
class CityRef(serializers.Serializer):
    def to_representation(self, city):
        return {'insee': city.insee, 'name': city.name, 'department': city.department} if city else None

    def to_internal_value(self, data):
        if data in (None, ''):
            return None
        key = data.get('insee') if isinstance(data, dict) else data
        city = City.objects.filter(insee=str(key)).first()
        if city is None:
            raise serializers.ValidationError('Commune inconnue (code INSEE attendu).')
        return city


@extend_schema_field({'type': 'array', 'items': {'type': 'object', 'properties': {'code': {'type': 'string'}, 'label': {'type': 'string', 'readOnly': True}}}, 'description': 'Écriture : liste de codes du référentiel.'})
class CodeListField(serializers.ListField):
    """Liste de codes d'un référentiel ↔ objets (objectifs, métiers ROME, domaines)."""

    def __init__(self, model, **kwargs):
        self.model = model
        super().__init__(child=serializers.CharField(), **kwargs)

    def to_representation(self, manager):
        return [{'code': o.code, 'label': o.label} for o in manager.all()]

    def to_internal_value(self, data):
        codes = super().to_internal_value(data)
        objs = list(self.model.objects.filter(code__in=codes))
        missing = set(codes) - {o.code for o in objs}
        if missing:
            raise serializers.ValidationError(f'Codes inconnus : {", ".join(sorted(missing))}.')
        return objs


class CountryMixin:
    def validate_country(self, value):
        from django_countries import countries

        code = value.upper()
        if code and code not in dict(countries):
            raise serializers.ValidationError('Code pays invalide.')
        return code


class ProfileSerializer(CountryMixin, StrictModelSerializer):
    city = CityRef(required=False, allow_null=True)
    completion = serializers.IntegerField(read_only=True)
    steps = serializers.SerializerMethodField()
    onboarding_done = serializers.SerializerMethodField()
    identity = serializers.SerializerMethodField()

    class Meta:
        model = CandidateProfile
        fields = ['identity', 'headline', 'summary', 'situation', 'birth_date', 'gender', 'city', 'address',
                  'country', 'postal_code',
                  'linkedin_url', 'website_url', 'experience_level', 'education_level', 'completion', 'steps',
                  'onboarding_done', 'onboarding_completed_at', 'onboarding_skipped_at', 'updated_at']
        read_only_fields = ['onboarding_completed_at', 'onboarding_skipped_at', 'updated_at']

    def get_steps(self, profile) -> list:
        from ..services import completion_steps
        return completion_steps(profile)

    def get_onboarding_done(self, profile) -> bool:
        return bool(profile.onboarding_completed_at or profile.onboarding_skipped_at)

    def get_identity(self, profile) -> dict:
        u = profile.user
        return {'first_name': u.first_name, 'last_name': u.last_name, 'email': u.email, 'phone': u.phone,
                'avatar_url': files.signed_url(u.avatar, self.context.get('request'), download=False)}

    def validate_birth_date(self, value):
        if value and not (date(1930, 1, 1) <= value <= date.today().replace(year=date.today().year - 14)):
            raise serializers.ValidationError('Date de naissance invalide.')
        return value

class PreferencesSerializer(CountryMixin, StrictModelSerializer):
    objectives = CodeListField(Objective, required=False)
    occupations = CodeListField(Occupation, required=False)
    domains = CodeListField(Domain, required=False)
    city = CityRef(required=False, allow_null=True)
    work_modes = serializers.ListField(child=serializers.ChoiceField(WorkMode.choices), required=False)
    contract_types = serializers.ListField(child=serializers.ChoiceField(ContractType.choices), required=False)

    class Meta:
        model = CareerPreferences
        fields = ['objectives', 'occupations', 'domains', 'keywords', 'city', 'city_text', 'country', 'radius_km', 'mobility', 'work_modes',
                  'contract_types', 'availability', 'available_from', 'salary_min', 'dealbreakers', 'updated_at']
        read_only_fields = ['updated_at']

    def validate_radius_km(self, value):
        if not 0 <= value <= 300:
            raise serializers.ValidationError('Rayon entre 0 et 300 km.')
        return value

    def validate(self, attrs):
        if attrs.get('availability') == CareerPreferences.Availability.DATE and not (
                attrs.get('available_from') or getattr(self.instance, 'available_from', None)):
            raise serializers.ValidationError({'available_from': ['Indiquez la date de disponibilité.']})
        return attrs

    def update(self, instance, validated):
        m2m = {k: validated.pop(k) for k in ('objectives', 'occupations', 'domains') if k in validated}
        instance = super().update(instance, validated)
        for field, values in m2m.items():
            getattr(instance, field).set(values)
        return instance


@extend_schema_field({'type': 'array', 'items': {'type': 'object', 'properties': {'id': {'type': 'string', 'format': 'uuid'}, 'name': {'type': 'string', 'readOnly': True}}}})
class SkillRefField(serializers.PrimaryKeyRelatedField):
    def to_representation(self, value):
        return {'id': str(value.pk), 'name': value.name}


class ExperienceSerializer(StrictModelSerializer):
    start = MonthField(source='start_date')
    end = MonthField(source='end_date', required=False, allow_null=True)
    city = CityRef(required=False, allow_null=True)
    occupation = serializers.SlugRelatedField(slug_field='code', queryset=Occupation.objects.all(), required=False,
                                              allow_null=True)
    skills = SkillRefField(many=True, queryset=Skill.objects.all(), required=False)

    class Meta:
        model = Experience
        fields = ['id', 'title', 'company', 'occupation', 'city', 'location', 'employment_type', 'start', 'end',
                  'current', 'description', 'skills', 'hidden', 'order']
        read_only_fields = ['id', 'order']

    def validate(self, attrs):
        start = attrs.get('start_date', getattr(self.instance, 'start_date', None))
        end = attrs.get('end_date', getattr(self.instance, 'end_date', None))
        current = attrs.get('current', getattr(self.instance, 'current', False))
        if current:
            attrs['end_date'] = None
        elif not end:
            raise serializers.ValidationError({'end': ['Indiquez la date de fin ou cochez « poste actuel ».']})
        elif start and end < start:
            raise serializers.ValidationError({'end': ['La fin précède le début.']})
        return attrs


class EducationSerializer(StrictModelSerializer):
    start = MonthField(source='start_date', required=False, allow_null=True)
    end = MonthField(source='end_date', required=False, allow_null=True)
    city = CityRef(required=False, allow_null=True)

    class Meta:
        model = Education
        fields = ['id', 'degree', 'level', 'school', 'field', 'city', 'location', 'start', 'end', 'in_progress',
                  'description', 'order']
        read_only_fields = ['id', 'order']

    def validate(self, attrs):
        start = attrs.get('start_date', getattr(self.instance, 'start_date', None))
        end = attrs.get('end_date', getattr(self.instance, 'end_date', None))
        if start and end and end < start:
            raise serializers.ValidationError({'end': ['La fin précède le début.']})
        return attrs


class CandidateSkillSerializer(StrictModelSerializer):
    skill_id = serializers.PrimaryKeyRelatedField(source='skill', queryset=Skill.objects.all(), required=False,
                                                  allow_null=True)
    name = serializers.CharField(max_length=255, required=False, allow_blank=True)
    logo_url = serializers.SerializerMethodField()

    class Meta:
        model = CandidateSkill
        fields = ['id', 'skill_id', 'name', 'kind', 'level', 'language_level', 'source', 'logo_url', 'order']
        read_only_fields = ['id', 'source', 'logo_url', 'order']
        extra_kwargs = {'kind': {'required': False}}

    def get_logo_url(self, obj) -> str | None:
        if obj.skill_id and obj.skill.logo_path:
            from django.templatetags.static import static
            request = self.context.get('request')
            return request.build_absolute_uri(static(obj.skill.logo_path)) if request else static(obj.skill.logo_path)
        return None

    def validate_level(self, value):
        if value is not None and not 1 <= value <= 4:
            raise serializers.ValidationError('Niveau de 1 à 4.')
        return value


class CVSerializer(StrictModelSerializer):
    file = serializers.SerializerMethodField()

    class Meta:
        model = CV
        fields = ['id', 'title', 'kind', 'template', 'language', 'headline', 'summary', 'featured_skills',
                  'target_job', 'is_main', 'file', 'created_at', 'updated_at']
        read_only_fields = ['id', 'kind', 'template', 'language', 'summary', 'featured_skills', 'target_job',
                            'is_main', 'file', 'created_at', 'updated_at']

    target_job = serializers.SerializerMethodField()

    def get_target_job(self, cv) -> dict | None:
        job = cv.target_job
        return {'id': str(job.pk), 'title': job.title, 'company': job.company_name} if job else None

    def get_file(self, cv) -> dict | None:
        f = cv.file
        if f is None:
            return None
        return {'name': f.original_name, 'size': f.size, 'mime_type': f.mime_type,
                'format': f.original_name.rsplit('.', 1)[-1].upper() if '.' in f.original_name else ''}


class GenerateCVSerializer(StrictSerializer):
    template = serializers.ChoiceField(CV.Template.choices)
    title = serializers.CharField(max_length=160, required=False, allow_blank=True, default='')
    headline = serializers.CharField(max_length=160, required=False, allow_blank=True, default='')
    language = serializers.ChoiceField([('fr', 'Français'), ('en', 'Anglais')], default='fr')
    # CV ciblé (après relecture de la proposition) :
    job_id = serializers.UUIDField(required=False)
    summary = serializers.CharField(max_length=2000, required=False, allow_blank=True, default='')
    featured_skills = serializers.ListField(child=serializers.CharField(max_length=255), required=False,
                                            max_length=15, default=list)


class JobRefSerializer(StrictSerializer):
    job_id = serializers.UUIDField()


class AdaptLetterSerializer(StrictSerializer):
    job_id = serializers.UUIDField()
    letter_id = serializers.UUIDField(required=False)
    text = serializers.CharField(required=False, allow_blank=True, max_length=8000)


class ShareLinkSerializer(serializers.ModelSerializer):
    url = serializers.SerializerMethodField()
    active = serializers.SerializerMethodField()

    class Meta:
        model = CVShareLink
        fields = ['token', 'url', 'expires_at', 'revoked_at', 'views', 'active', 'created_at']

    def get_url(self, link) -> str:
        from django.conf import settings
        return f"{settings.FRONTEND_URL.rstrip('/')}/cv/{link.token}"

    def get_active(self, link) -> bool:
        from django.utils import timezone
        return link.revoked_at is None and link.expires_at > timezone.now()


class ExtractionSerializer(serializers.ModelSerializer):
    class Meta:
        model = CVExtraction
        fields = ['id', 'cv', 'status', 'method', 'result', 'error', 'confirmed_at', 'created_at']


class ConfirmExtractionSerializer(StrictSerializer):
    """La proposition, relue et corrigée par le candidat."""
    identity = serializers.DictField(required=False)
    headline = serializers.CharField(required=False, allow_blank=True, max_length=160)
    summary = serializers.CharField(required=False, allow_blank=True)
    experience_level = serializers.CharField(required=False, allow_blank=True)
    experiences = serializers.ListField(child=serializers.DictField(), required=False)
    education = serializers.ListField(child=serializers.DictField(), required=False)
    skills = serializers.ListField(child=serializers.DictField(), required=False)
    languages = serializers.ListField(child=serializers.DictField(), required=False)
    occupations = serializers.ListField(child=serializers.CharField(), required=False)


class LetterSerializer(StrictModelSerializer):
    target_job_id = serializers.UUIDField(required=False, allow_null=True, write_only=True,
                                          help_text='Lettre adaptée à une offre (après relecture).')
    target_job = serializers.SerializerMethodField()

    class Meta:
        model = CoverLetter
        fields = ['id', 'title', 'body', 'kind', 'tags', 'is_main', 'archived', 'target_job', 'target_job_id',
                  'created_at', 'updated_at']
        read_only_fields = ['id', 'kind', 'is_main', 'archived', 'target_job', 'created_at', 'updated_at']

    def get_target_job(self, letter) -> dict | None:
        job = letter.target_job
        return {'id': str(job.pk), 'title': job.title, 'company': job.company_name} if job else None


class LetterTemplateSerializer(serializers.ModelSerializer):
    class Meta:
        model = LetterTemplate
        fields = ['code', 'title', 'description', 'body', 'tags', 'language', 'color', 'tint']
