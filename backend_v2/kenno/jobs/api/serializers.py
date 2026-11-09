"""Contrats de l'API des offres côté candidat (liste, détail, match, signalement, favoris, alertes)."""
from rest_framework import serializers

from kenno.catalog.constants import ContractType, ExperienceLevel, WorkMode
from kenno.core import files
from kenno.core.api.serializers import StrictModelSerializer, StrictSerializer
from kenno.matching.models import SavedSearch

from ..models import Job, JobQuestion, JobReport, SavedJob


class CompanyBrief(serializers.Serializer):
    """Entreprise inscrite (slug, logo, vérifiée) ou simple nom d'une offre importée."""

    def to_representation(self, job):
        request = self.context.get('request')
        if job.company_id:
            c = job.company
            return {'slug': c.slug, 'name': c.name, 'verified': c.status == 'verified',
                    'logo_url': files.signed_url(c.logo, request) if c.logo_id else None,
                    'rating': float(c.rating) if c.rating is not None else None}
        return {'slug': None, 'name': job.external_company_name, 'verified': False,
                'logo_url': job.external_company_logo or None, 'rating': None}


class MatchComponent(serializers.Serializer):
    key = serializers.CharField()
    label = serializers.CharField()
    weight = serializers.IntegerField()
    score = serializers.IntegerField()
    status = serializers.ChoiceField(choices=['met', 'partial', 'missing', 'unknown'])
    detail = serializers.CharField()


class MatchSerializer(serializers.Serializer):
    score = serializers.IntegerField()
    level = serializers.ChoiceField(choices=['excellent', 'good', 'fair', 'low'])
    components = MatchComponent(many=True)
    skills_matched = serializers.ListField(child=serializers.CharField())
    skills_missing = serializers.ListField(child=serializers.CharField())


class JobListSerializer(serializers.ModelSerializer):
    company = serializers.SerializerMethodField()
    city = serializers.SerializerMethodField()
    occupation = serializers.SerializerMethodField()
    source = serializers.SerializerMethodField()
    skills = serializers.SerializerMethodField()
    distance_km = serializers.SerializerMethodField()
    match = serializers.SerializerMethodField()
    saved = serializers.SerializerMethodField()
    apply_url = serializers.SerializerMethodField()

    class Meta:
        model = Job
        fields = ['id', 'title', 'summary', 'company', 'city', 'location_label', 'country', 'occupation',
                  'contract_type', 'schedule', 'work_mode', 'experience_level', 'salary_min', 'salary_max',
                  'salary_period', 'salary_currency', 'salary_label', 'apply_method', 'apply_url', 'top',
                  'published_at', 'source', 'skills', 'distance_km', 'match', 'saved']

    def get_apply_url(self, job) -> str | None:
        return job.apply_url or None if job.apply_method == Job.ApplyMethod.EXTERNAL else None

    def get_company(self, job) -> dict:
        return CompanyBrief(context=self.context).to_representation(job)

    def get_city(self, job) -> dict | None:
        c = job.city
        return {'insee': c.insee, 'name': c.name, 'department': c.department} if c else None

    def get_occupation(self, job) -> dict | None:
        o = job.occupation
        return {'code': o.code, 'label': o.label} if o else None

    def get_source(self, job) -> dict | None:
        """Attribution obligatoire des offres importées (nom et lien de la source)."""
        if job.company_id or not job.provider_id:
            return None
        p = job.provider
        return {'code': p.code, 'name': p.name, 'attribution': p.attribution or p.name,
                'url': p.attribution_url or None}

    def get_skills(self, job) -> list[str]:
        return [s.label for s in list(job.skills.all())[:8]]

    def get_distance_km(self, job) -> float | None:
        d = getattr(job, 'distance_km', None)
        return round(d, 1) if d is not None else None

    def get_match(self, job) -> dict | None:
        detail = self.context.get('matches', {}).get(job.pk)
        return {'score': detail['score'], 'level': detail['level']} if detail else None

    def get_saved(self, job) -> bool:
        return job.pk in self.context.get('saved_ids', set())


class QuestionSerializer(serializers.ModelSerializer):
    class Meta:
        model = JobQuestion
        fields = ['id', 'label', 'kind', 'choices', 'required']


class JobDetailSerializer(JobListSerializer):
    skills = serializers.SerializerMethodField()
    questions = QuestionSerializer(many=True, read_only=True)
    company_profile = serializers.SerializerMethodField()
    reported = serializers.SerializerMethodField()

    class Meta(JobListSerializer.Meta):
        fields = JobListSerializer.Meta.fields + [
            'description_html', 'missions', 'requirements', 'benefits', 'education_level', 'expires_at',
            'questions', 'company_profile', 'views_count', 'reported']

    def get_skills(self, job) -> list[dict]:
        return [{'label': s.label, 'required': s.required, 'skill_id': s.skill_id} for s in job.skills.all()]

    def get_company_profile(self, job) -> dict | None:
        if not job.company_id:
            return None
        c = job.company
        return {'description': c.description, 'industry': c.industry, 'size': c.size, 'website': c.website or None,
                'reviews_count': c.reviews_count,
                'open_jobs': c.jobs.filter(status=Job.Status.PUBLISHED, canonical__isnull=True).count()}

    def get_reported(self, job) -> bool:
        return bool(self.context.get('reported'))


class ReportSerializer(StrictSerializer):
    reason = serializers.ChoiceField(choices=JobReport.Reason.choices)
    detail = serializers.CharField(max_length=2000, required=False, allow_blank=True)

    def validate(self, data):
        if data['reason'] == JobReport.Reason.OTHER and not data.get('detail', '').strip():
            raise serializers.ValidationError({'detail': ['Précisez le motif.']})
        return data


class SavedJobSerializer(StrictModelSerializer):
    job = serializers.SerializerMethodField()
    job_id = serializers.UUIDField(write_only=True)

    class Meta:
        model = SavedJob
        fields = ['id', 'job', 'job_id', 'archived', 'note', 'created_at']
        read_only_fields = ['id', 'created_at']

    def get_job(self, saved) -> dict:
        ctx = dict(self.context)
        ctx['saved_ids'] = {saved.job_id}
        data = JobListSerializer(saved.job, context=ctx).data
        data['available'] = saved.job.status == Job.Status.PUBLISHED
        return data


SEARCH_KEYS = {'q', 'contract', 'work_mode', 'experience', 'occupation', 'city', 'radius_km', 'salary_min',
               'posted_within', 'country', 'company', 'source', 'sort'}


class SearchQueryField(serializers.DictField):
    """Mêmes paramètres que GET /jobs/ ; les clés inconnues sont refusées."""

    def to_internal_value(self, data):
        data = super().to_internal_value(data)
        unknown = set(data) - SEARCH_KEYS
        if unknown:
            raise serializers.ValidationError(f'Critère inconnu : {", ".join(sorted(unknown))}.')
        for key, allowed in (('contract', ContractType.values), ('work_mode', WorkMode.values),
                             ('experience', ExperienceLevel.values)):
            values = data.get(key) or []
            values = values.split(',') if isinstance(values, str) else values
            if any(v not in allowed for v in values):
                raise serializers.ValidationError(f'Valeur inconnue pour {key}.')
        return data


class SavedSearchSerializer(StrictModelSerializer):
    query = SearchQueryField()
    new_count = serializers.SerializerMethodField()

    class Meta:
        model = SavedSearch
        fields = ['id', 'label', 'query', 'notify', 'frequency', 'channels', 'active', 'last_run_at',
                  'last_seen_at', 'new_count', 'created_at']
        read_only_fields = ['id', 'last_run_at', 'last_seen_at', 'new_count', 'created_at']

    def validate_channels(self, value):
        bad = set(value) - {'push', 'email', 'in_app'}
        if bad:
            raise serializers.ValidationError('Canaux possibles : push, email, in_app.')
        return sorted(set(value))

    def get_new_count(self, obj) -> int:
        """Offres parues depuis la dernière consultation de la recherche (badge « nouvelles »)."""
        from kenno.jobs.search import search
        qs, _ = search(obj.user, obj.query or {})
        since = obj.last_seen_at or obj.created_at
        return qs.filter(created_at__gt=since).count()


class InterpretSerializer(StrictSerializer):
    text = serializers.CharField(max_length=300)
