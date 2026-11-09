"""
API des offres côté candidat (/api/v1/jobs/…) et de ses listes personnelles (/api/v1/me/…).

La recherche et le détail sont publics (accueil invité) ; le score de match, les favoris, les alertes et
« pas intéressé » demandent un compte candidat. Le signalement est ouvert à tout compte connecté.
"""
import hashlib

from django.db import IntegrityError, transaction
from django.db.models import F, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, extend_schema, inline_serializer
from rest_framework import mixins, serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from kenno.ai.client import AI_METHODS
from kenno.candidates.api.views import IsCandidate
from kenno.companies.models import Company, CompanyRelation
from kenno.core.api.errors import Conflict
from kenno.core.api.pagination import Pagination
from kenno.core.audit import client_ip
from kenno.matching import services as matching
from kenno.matching.models import MatchSignal, SavedSearch, SearchHistory

from .. import interpret as interpret_mod
from ..models import Job, JobReport, JobView, SavedJob
from ..search import popular_searches, search
from . import serializers as s

SEARCH_PARAMS = [
    OpenApiParameter('q', str, description='Texte libre (métier, compétence, entreprise)'),
    OpenApiParameter('contract', str, description='Codes séparés par des virgules'),
    OpenApiParameter('work_mode', str, description='onsite, hybrid, remote (virgules)'),
    OpenApiParameter('experience', str, description='Niveaux (virgules)'),
    OpenApiParameter('occupation', str, description='Codes ROME (virgules)'),
    OpenApiParameter('city', str, description='Code INSEE de la commune'),
    OpenApiParameter('radius_km', int, description='Rayon autour de la commune (défaut 30)'),
    OpenApiParameter('salary_min', int, description='Brut annuel minimum'),
    OpenApiParameter('posted_within', int, description='Publiée depuis N jours'),
    OpenApiParameter('country', str), OpenApiParameter('company', str, description='Slug entreprise'),
    OpenApiParameter('source', str, description='Codes fournisseur (virgules)'),
    OpenApiParameter('sort', str, enum=['relevance', 'recent', 'distance', 'salary', 'match']),
    OpenApiParameter('page', int), OpenApiParameter('page_size', int),
]


def is_candidate(user):
    return bool(user and user.is_authenticated and user.role == 'candidate')


def list_context(request, jobs, matches=None):
    ctx = {'request': request, 'matches': matches or {}}
    if is_candidate(request.user):
        ctx['saved_ids'] = set(SavedJob.objects.filter(user=request.user, job__in=[j.pk for j in jobs])
                               .values_list('job_id', flat=True))
    return ctx


def detail_queryset(user):
    """Ce qu'on peut ouvrir par lien direct : publiée (même privée), ou expirée / clôturée (affichée comme telle)."""
    qs = (Job.objects.filter(status__in=[Job.Status.PUBLISHED, Job.Status.EXPIRED, Job.Status.CLOSED])
          .filter(Q(company__isnull=True) | Q(company__status='verified'))
          .select_related('company', 'city', 'provider', 'occupation__domain')
          .prefetch_related('skills', 'questions'))
    return qs


class JobDetailOut(s.JobDetailSerializer):
    class Meta(s.JobDetailSerializer.Meta):
        fields = s.JobDetailSerializer.Meta.fields + ['status']


class JobsView(APIView):
    """Recherche d'offres (publique)."""
    permission_classes = [AllowAny]

    @extend_schema(operation_id='jobs_search', parameters=SEARCH_PARAMS, responses={200: inline_serializer('JobSearchPage', {
        'count': serializers.IntegerField(), 'next': serializers.CharField(allow_null=True),
        'previous': serializers.CharField(allow_null=True), 'results': s.JobListSerializer(many=True),
        'sort': serializers.CharField(), 'city': serializers.DictField(allow_null=True)})})
    def get(self, request):
        params = {k: v for k, v in request.query_params.items() if k in s.SEARCH_KEYS}
        wants_match = params.get('sort') == 'match'
        if wants_match:
            params.pop('sort')
        qs, info = search(request.user, params)
        _remember_search(request, params)
        city = info['city']
        city_out = {'insee': city.insee, 'name': city.name, 'department': city.department} if city else None
        pager = Pagination()
        if wants_match and is_candidate(request.user):
            size = pager.get_page_size(request)
            try:
                page_no = max(1, int(request.query_params.get('page', 1)))
            except ValueError:
                page_no = 1
            scored, total = matching.sort_by_match(request.user, qs, size, (page_no - 1) * size)
            jobs = [j for j, _ in scored]
            matches = {j.pk: d for j, d in scored}
            return Response({'count': total, 'next': None if page_no * size >= total else page_no + 1,
                             'previous': page_no - 1 if page_no > 1 else None, 'sort': 'match', 'city': city_out,
                             'results': s.JobListSerializer(jobs, many=True,
                                                            context=list_context(request, jobs, matches)).data})
        page = pager.paginate_queryset(matching.with_skills(qs), request, view=self)
        matches = {}
        if is_candidate(request.user) and page:
            ctx = matching.engine.load_candidate(request.user)
            if matching.profile_ready(ctx):
                matches = {j.pk: d for j, d in matching.score_jobs(page, ctx)}
        response = pager.get_paginated_response(
            s.JobListSerializer(page, many=True, context=list_context(request, page, matches)).data)
        response.data['sort'] = info['sort']
        response.data['city'] = city_out
        return response


def _remember_search(request, params):
    q = (params.get('q') or '').strip()
    if not q and not any(params.get(k) for k in ('contract', 'city', 'occupation')):
        return
    user = request.user if request.user.is_authenticated else None
    filters = {k: v for k, v in params.items() if k not in ('q', 'sort') and v}
    if user is not None:
        last = SearchHistory.objects.filter(user=user).first()
        if last and last.query == q[:200] and last.filters == filters:
            return
    SearchHistory.objects.create(user=user, query=q[:200], filters=filters)


class RecommendedView(APIView):
    permission_classes = [IsCandidate]

    @extend_schema(parameters=[OpenApiParameter('limit', int), OpenApiParameter('offset', int)],
                   responses={200: inline_serializer('Recommendations', {
                       'profile_ready': serializers.BooleanField(), 'count': serializers.IntegerField(),
                       'results': s.JobListSerializer(many=True)})})
    def get(self, request):
        try:
            limit = min(max(int(request.query_params.get('limit', 20)), 1), 100)
            offset = max(int(request.query_params.get('offset', 0)), 0)
        except ValueError:
            limit, offset = 20, 0
        pairs, ready, total = matching.recommendations(request.user, limit=limit, offset=offset)
        jobs = [j for j, _ in pairs]
        return Response({'profile_ready': ready, 'count': total,
                         'results': s.JobListSerializer(jobs, many=True, context=list_context(
                             request, jobs, {j.pk: d for j, d in pairs})).data})


class LatestJobsView(APIView):
    """Dernières offres publiées (accueil invité)."""
    permission_classes = [AllowAny]

    @extend_schema(parameters=[OpenApiParameter('limit', int)], responses={200: s.JobListSerializer(many=True)})
    def get(self, request):
        try:
            limit = min(max(int(request.query_params.get('limit', 20)), 1), 100)
        except ValueError:
            limit = 20
        qs, _ = search(request.user, {'sort': 'recent'})
        jobs = list(matching.with_skills(qs)[:limit])
        matches = {}
        if is_candidate(request.user) and jobs:
            ctx = matching.engine.load_candidate(request.user)
            matches = {j.pk: d for j, d in matching.score_jobs(jobs, ctx)}
        return Response(s.JobListSerializer(jobs, many=True, context=list_context(request, jobs, matches)).data)


class PopularSearchesView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(responses={200: {'type': 'array', 'items': {'type': 'string'}}})
    def get(self, request):
        return Response(popular_searches())


class InterpretView(APIView):
    """Recherche en langage naturel → filtres proposés (modifiables avant application)."""
    permission_classes = [AllowAny]
    throttle_scope = 'ai'

    def get_throttles(self):
        from rest_framework.throttling import ScopedRateThrottle
        return [ScopedRateThrottle()]

    @extend_schema(request=s.InterpretSerializer, responses={200: inline_serializer('InterpretedSearch', {
        'q': serializers.CharField(), 'contract': serializers.ListField(child=serializers.CharField()),
        'work_mode': serializers.ListField(child=serializers.CharField()),
        'experience': serializers.ListField(child=serializers.CharField()),
        'city': serializers.DictField(allow_null=True), 'radius_km': serializers.IntegerField(allow_null=True),
        'salary_min': serializers.IntegerField(allow_null=True),
        'method': serializers.ChoiceField(choices=AI_METHODS)})})
    def post(self, request):
        data = s.InterpretSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        user = request.user if request.user.is_authenticated else None
        return Response(interpret_mod.interpret(data.validated_data['text'], user))


class JobDetailView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(operation_id='jobs_detail', responses={200: JobDetailOut})
    def get(self, request, pk):
        job = get_object_or_404(detail_queryset(request.user), pk=pk)
        if job.canonical_id:   # doublon d'une autre source : on sert l'offre de référence
            canonical = detail_queryset(request.user).filter(pk=job.canonical_id).first()
            job = canonical or job
        _count_view(request, job)
        ctx = list_context(request, [job])
        if request.user.is_authenticated:
            ctx['reported'] = JobReport.objects.filter(job=job, reporter=request.user).exists()
        if is_candidate(request.user):
            ctx['matches'] = {job.pk: matching.match_for(request.user, job)}
        return Response(JobDetailOut(job, context=ctx).data)


def _count_view(request, job):
    if request.user.is_authenticated:
        key = f'u:{request.user.pk}'
    else:
        raw = f"{client_ip(request)}|{request.META.get('HTTP_USER_AGENT', '')}"
        key = 'a:' + hashlib.sha256(raw.encode()).hexdigest()[:40]
    _, created = JobView.objects.get_or_create(job=job, viewer_key=key, day=timezone.localdate())
    if created:
        Job.objects.filter(pk=job.pk).update(views_count=F('views_count') + 1)
    if is_candidate(request.user):
        matching.record_signal(request.user, job, MatchSignal.Kind.VIEW)


class JobMatchView(APIView):
    permission_classes = [IsCandidate]

    @extend_schema(responses={200: s.MatchSerializer})
    def get(self, request, pk):
        job = get_object_or_404(detail_queryset(request.user), pk=pk)
        return Response(matching.match_for(request.user, job))


class JobReportView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(request=s.ReportSerializer, responses={201: None})
    def post(self, request, pk):
        job = get_object_or_404(detail_queryset(request.user), pk=pk)
        data = s.ReportSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        try:
            with transaction.atomic():
                JobReport.objects.create(job=job, reporter=request.user, reporter_role=request.user.role,
                                         reason=data.validated_data['reason'],
                                         detail=data.validated_data.get('detail', ''))
        except IntegrityError:
            raise Conflict('Vous avez déjà signalé cette offre.')
        if job.flag == 'ok':
            Job.objects.filter(pk=job.pk).update(flag='reported')
        return Response({'detail': 'Merci, notre équipe va examiner cette offre.'}, status=status.HTTP_201_CREATED)


class JobDismissView(APIView):
    """« Pas intéressé » : l'offre sort des recommandations (annulable)."""
    permission_classes = [IsCandidate]

    @extend_schema(request=None, responses={204: None})
    def post(self, request, pk):
        job = get_object_or_404(Job, pk=pk)
        matching.record_signal(request.user, job, MatchSignal.Kind.DISMISS)
        return Response(status=status.HTTP_204_NO_CONTENT)

    @extend_schema(responses={204: None})
    def delete(self, request, pk):
        job = get_object_or_404(Job, pk=pk)
        matching.undo_signal(request.user, job, MatchSignal.Kind.DISMISS)
        return Response(status=status.HTTP_204_NO_CONTENT)


# ------------------------------------------------------------------ listes personnelles (/me/…)
class SavedJobViewSet(mixins.ListModelMixin, mixins.CreateModelMixin, mixins.UpdateModelMixin,
                      mixins.DestroyModelMixin, viewsets.GenericViewSet):
    permission_classes = [IsCandidate]
    serializer_class = s.SavedJobSerializer
    pagination_class = Pagination
    http_method_names = ['get', 'post', 'patch', 'delete']
    lookup_value_regex = '[0-9a-f-]{36}'

    def get_queryset(self):
        if getattr(self, 'swagger_fake_view', False):
            return SavedJob.objects.none()
        qs = (SavedJob.objects.filter(user=self.request.user)
              .select_related('job__company', 'job__city', 'job__provider', 'job__occupation')
              .prefetch_related('job__skills'))
        archived = self.request.query_params.get('archived')
        if archived in ('true', 'false'):
            qs = qs.filter(archived=archived == 'true')
        return qs

    @extend_schema(parameters=[OpenApiParameter('archived', bool)])
    def list(self, request, *args, **kwargs):
        return super().list(request, *args, **kwargs)

    def perform_create(self, serializer):
        job = get_object_or_404(detail_queryset(self.request.user), pk=serializer.validated_data.pop('job_id'))
        if SavedJob.objects.filter(user=self.request.user, job=job).exists():
            raise Conflict('Offre déjà enregistrée.')
        serializer.save(user=self.request.user, job=job)
        matching.record_signal(self.request.user, job, MatchSignal.Kind.SAVE)

    def perform_update(self, serializer):
        serializer.validated_data.pop('job_id', None)
        serializer.save()

    def perform_destroy(self, instance):
        matching.undo_signal(self.request.user, instance.job, MatchSignal.Kind.SAVE)
        instance.delete()


class CompanyRelationSerializer(s.StrictModelSerializer):
    company = serializers.SlugRelatedField(slug_field='slug', queryset=Company.objects.filter(status='verified'),
                                           required=False, allow_null=True)
    company_name = serializers.SerializerMethodField()

    class Meta:
        model = CompanyRelation
        fields = ['id', 'kind', 'company', 'external_name', 'company_name', 'created_at']
        read_only_fields = ['id', 'company_name', 'created_at']

    def get_company_name(self, rel) -> str:
        return rel.company.name if rel.company_id else rel.external_name

    def validate(self, data):
        if bool(data.get('company')) == bool((data.get('external_name') or '').strip()):
            raise serializers.ValidationError('Indiquez soit une entreprise inscrite, soit un nom d’entreprise.')
        data['external_name'] = (data.get('external_name') or '').strip()
        return data


class CompanyRelationViewSet(mixins.ListModelMixin, mixins.CreateModelMixin, mixins.DestroyModelMixin,
                             viewsets.GenericViewSet):
    """Entreprises suivies / masquées. Masquer retire leurs offres de la recherche et des recommandations."""
    permission_classes = [IsCandidate]
    serializer_class = CompanyRelationSerializer
    lookup_value_regex = '[0-9a-f-]{36}'

    def get_queryset(self):
        if getattr(self, 'swagger_fake_view', False):
            return CompanyRelation.objects.none()
        qs = CompanyRelation.objects.filter(user=self.request.user).select_related('company')
        kind = self.request.query_params.get('kind')
        return qs.filter(kind=kind) if kind in CompanyRelation.Kind.values else qs

    @extend_schema(parameters=[OpenApiParameter('kind', str, enum=['follow', 'hide'])])
    def list(self, request, *args, **kwargs):
        return super().list(request, *args, **kwargs)

    def perform_create(self, serializer):
        try:
            with transaction.atomic():
                serializer.save(user=self.request.user)
        except IntegrityError:
            raise Conflict('Déjà enregistré.')


class SavedSearchViewSet(viewsets.ModelViewSet):
    """Recherches enregistrées ; `notify` en fait une alerte (push / e-mail selon la fréquence)."""
    permission_classes = [IsCandidate]
    serializer_class = s.SavedSearchSerializer
    http_method_names = ['get', 'post', 'patch', 'delete']
    lookup_value_regex = '[0-9a-f-]{36}'

    def get_queryset(self):
        if getattr(self, 'swagger_fake_view', False):
            return SavedSearch.objects.none()
        return SavedSearch.objects.filter(user=self.request.user).select_related('user')

    def perform_create(self, serializer):
        if SavedSearch.objects.filter(user=self.request.user).count() >= 30:
            raise Conflict('30 recherches enregistrées au maximum.')
        serializer.save(user=self.request.user)

    @extend_schema(request=None, responses={200: s.SavedSearchSerializer})
    @action(detail=True, methods=['post'])
    def seen(self, request, pk=None):
        """La recherche a été ouverte : le badge « nouvelles offres » repart de zéro."""
        obj = self.get_object()
        obj.last_seen_at = timezone.now()
        obj.save(update_fields=['last_seen_at', 'updated_at'])
        return Response(self.get_serializer(obj).data)


class SearchHistoryOut(serializers.ModelSerializer):
    class Meta:
        model = SearchHistory
        fields = ['id', 'query', 'filters', 'created_at']


class SearchHistoryView(APIView):
    permission_classes = [IsCandidate]

    @extend_schema(responses={200: SearchHistoryOut(many=True)})
    def get(self, request):
        return Response(SearchHistoryOut(SearchHistory.objects.filter(user=request.user)[:20], many=True).data)

    @extend_schema(operation_id='me_search_history_clear', responses={204: None})
    def delete(self, request):
        SearchHistory.objects.filter(user=request.user).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class SearchHistoryItemView(APIView):
    permission_classes = [IsCandidate]

    @extend_schema(responses={204: None})
    def delete(self, request, pk):
        get_object_or_404(SearchHistory, pk=pk, user=request.user).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class MyReportOut(serializers.ModelSerializer):
    job = serializers.SerializerMethodField()

    class Meta:
        model = JobReport
        fields = ['id', 'job', 'reason', 'detail', 'status', 'resolution_note', 'created_at', 'handled_at']

    def get_job(self, r) -> dict:
        return {'id': str(r.job_id), 'title': r.job.title, 'company': r.job.company_name}


class MyReportsView(APIView):
    """Offres que j'ai signalées (elles sont masquées de mes résultats) et suite donnée par la modération."""
    permission_classes = [IsAuthenticated]

    @extend_schema(responses={200: MyReportOut(many=True)})
    def get(self, request):
        qs = JobReport.objects.filter(reporter=request.user).select_related('job__company').order_by('-created_at')
        return Response(MyReportOut(qs, many=True).data)


class MyReportView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(responses={204: None})
    def delete(self, request, pk):
        """Annuler un signalement encore à traiter : l'offre réapparaît dans mes résultats."""
        report = get_object_or_404(JobReport, pk=pk, reporter=request.user)
        if report.status != JobReport.Status.OPEN:
            raise Conflict('Ce signalement a déjà été traité.')
        job_id = report.job_id
        report.delete()
        if not JobReport.objects.filter(job_id=job_id, status=JobReport.Status.OPEN).exists():
            Job.objects.filter(pk=job_id, flag='reported').update(flag='ok')
        return Response(status=status.HTTP_204_NO_CONTENT)
