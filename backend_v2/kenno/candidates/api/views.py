"""API du profil candidat (/api/v1/me/…). Tout est limité au candidat connecté."""
from django.db import transaction
from django.db.models import Max
from django.http import Http404
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import mixins, serializers, status, viewsets
from rest_framework.decorators import action
from rest_framework.parsers import JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny, BasePermission
from rest_framework.response import Response
from rest_framework.views import APIView

from kenno.ai.client import AI_METHODS
from kenno.catalog.api.views import SkillOut
from kenno.core import files
from kenno.core.api.throttles import AIThrottle

from .. import services
from ..models import CV, CandidateSkill, CVExtraction, CVShareLink, CoverLetter, LetterTemplate
from . import serializers as s


class IsCandidate(BasePermission):
    message = 'Espace réservé aux candidats.'

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and request.user.role == 'candidate')


class CandidateMixin:
    permission_classes = [IsCandidate]
    lookup_value_regex = '[0-9a-f-]{36}'

    def fake(self):
        """Génération du schéma OpenAPI (pas d'utilisateur réel)."""
        return getattr(self, 'swagger_fake_view', False)

    @property
    def profile(self):
        if not hasattr(self, '_profile'):
            self._profile = services.profile_of(self.request.user)
        return self._profile


def _changed(profile):
    services.refresh_completion(profile)


# ------------------------------------------------------------------ profil, onboarding, préférences
class ProfileView(CandidateMixin, APIView):
    @extend_schema(responses={200: s.ProfileSerializer})
    def get(self, request):
        services.refresh_completion(self.profile)
        return Response(s.ProfileSerializer(self.profile, context={'request': request}).data)

    @extend_schema(request=s.ProfileSerializer, responses={200: s.ProfileSerializer})
    def patch(self, request):
        data = s.ProfileSerializer(self.profile, data=request.data, partial=True, context={'request': request})
        data.is_valid(raise_exception=True)
        data.save()
        _changed(self.profile)
        return Response(s.ProfileSerializer(self.profile, context={'request': request}).data)


class SkillAnalysisView(CandidateMixin, APIView):
    """Analyse réelle des compétences du candidat face aux offres qu'il vise (forces, lacunes, couverture)."""

    @extend_schema(responses={200: inline_serializer('SkillAnalysis', {
        'profile_ready': serializers.BooleanField(),
        'jobs_considered': serializers.IntegerField(),
        'coverage': serializers.IntegerField(allow_null=True),
        'strengths': serializers.ListField(child=serializers.DictField()),
        'gaps': serializers.ListField(child=serializers.DictField()),
    })})
    def get(self, request):
        from kenno.matching.services import skill_analysis
        return Response(skill_analysis(request.user))


class OnboardingView(CandidateMixin, APIView):
    @extend_schema(request={'application/json': {'type': 'object', 'properties': {'skipped': {'type': 'boolean'}}}},
                   responses={200: s.ProfileSerializer})
    def post(self, request):
        unknown = set(request.data) - {'skipped'}
        if unknown:
            return Response({'code': 'validation_error', 'detail': 'Champ inconnu.',
                             'fields': {k: ['Champ inconnu.'] for k in unknown}}, status=400)
        services.complete_onboarding(self.profile, skipped=bool(request.data.get('skipped')))
        return Response(s.ProfileSerializer(self.profile, context={'request': request}).data)


class PreferencesView(CandidateMixin, APIView):
    @extend_schema(responses={200: s.PreferencesSerializer})
    def get(self, request):
        return Response(s.PreferencesSerializer(self.profile.preferences).data)

    @extend_schema(request=s.PreferencesSerializer, responses={200: s.PreferencesSerializer})
    def patch(self, request):
        data = s.PreferencesSerializer(self.profile.preferences, data=request.data, partial=True)
        data.is_valid(raise_exception=True)
        data.save()
        _changed(self.profile)
        return Response(s.PreferencesSerializer(self.profile.preferences).data)


# ------------------------------------------------------------------ parcours
class _OrderedViewSet(CandidateMixin, viewsets.ModelViewSet):
    related = None
    http_method_names = ['get', 'post', 'patch', 'delete']

    def get_queryset(self):
        if self.fake():
            return self.serializer_class.Meta.model.objects.none()
        return getattr(self.profile, self.related).all()

    def perform_create(self, serializer):
        serializer.save(profile=self.profile,
                        order=(self.get_queryset().aggregate(m=Max('order'))['m'] or 0) + 1)
        _changed(self.profile)

    def perform_update(self, serializer):
        serializer.save()
        _changed(self.profile)

    def perform_destroy(self, instance):
        instance.delete()
        _changed(self.profile)

    @extend_schema(request={'application/json': {'type': 'object', 'properties': {
        'ids': {'type': 'array', 'items': {'type': 'string', 'format': 'uuid'}}}}}, responses={204: None})
    @action(detail=False, methods=['post'])
    def reorder(self, request):
        ids = [str(i) for i in request.data.get('ids', [])]
        owned = {str(pk) for pk in self.get_queryset().values_list('pk', flat=True)}
        if set(ids) != owned:
            return Response({'code': 'validation_error', 'detail': 'La liste doit contenir tous vos éléments.',
                             'fields': {'ids': ['Liste incomplète ou inconnue.']}}, status=400)
        with transaction.atomic():
            for order, pk in enumerate(ids, 1):
                self.get_queryset().filter(pk=pk).update(order=order)
        return Response(status=status.HTTP_204_NO_CONTENT)


class ExperienceViewSet(_OrderedViewSet):
    serializer_class = s.ExperienceSerializer
    related = 'experiences'


class EducationViewSet(_OrderedViewSet):
    serializer_class = s.EducationSerializer
    related = 'education'


class SkillViewSet(CandidateMixin, mixins.ListModelMixin, mixins.CreateModelMixin, mixins.UpdateModelMixin,
                   mixins.DestroyModelMixin, viewsets.GenericViewSet):
    serializer_class = s.CandidateSkillSerializer
    http_method_names = ['get', 'post', 'patch', 'delete']

    def get_queryset(self):
        if self.fake():
            return CandidateSkill.objects.none()
        qs = self.profile.skills.select_related('skill')
        kind = self.request.query_params.get('kind')
        return qs.filter(kind=kind) if kind else qs

    def create(self, request, *args, **kwargs):
        data = self.get_serializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        obj = services.add_skill(self.profile, name=v.get('name', ''), skill=v.get('skill'), kind=v.get('kind', ''),
                                 level=v.get('level'), language_level=v.get('language_level', ''))
        return Response(self.get_serializer(obj).data, status=status.HTTP_201_CREATED)

    def perform_update(self, serializer):
        allowed = {'level', 'language_level'}
        if set(serializer.validated_data) - allowed:
            from rest_framework.exceptions import ValidationError
            raise ValidationError({k: ['Seul le niveau est modifiable.'] for k in set(serializer.validated_data) - allowed})
        serializer.save()

    def perform_destroy(self, instance):
        instance.delete()
        _changed(self.profile)

    @extend_schema(responses={200: SkillOut(many=True)})
    @action(detail=False)
    def suggestions(self, request):
        """Compétences typiques des métiers visés (fiches ROME), absentes du profil."""
        return Response(SkillOut(services.skill_suggestions(self.profile), many=True,
                                 context={'request': request}).data)


# ------------------------------------------------------------------ CV
def _job(job_id, user):
    """Offre consultable par le candidat (publiée, même privée par lien direct)."""
    from kenno.jobs.api.views import detail_queryset
    return get_object_or_404(detail_queryset(user), pk=job_id)


class CVViewSet(CandidateMixin, mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.UpdateModelMixin,
                mixins.DestroyModelMixin, viewsets.GenericViewSet):
    serializer_class = s.CVSerializer
    http_method_names = ['get', 'post', 'patch', 'delete']
    parser_classes = [JSONParser, MultiPartParser]

    def get_queryset(self):
        if self.fake():
            return CV.objects.none()
        return self.profile.cvs.select_related('file')

    @extend_schema(request={'multipart/form-data': {'type': 'object', 'properties': {
        'file': {'type': 'string', 'format': 'binary'}, 'title': {'type': 'string'},
        'extract': {'type': 'boolean'}}}}, responses={201: dict})
    def create(self, request, *args, **kwargs):
        """Importer un CV (PDF / DOCX, 5 Mo). `extract=true` lance la lecture (proposition à relire)."""
        unknown = set(request.data) - {'file', 'title', 'extract'}
        if unknown:
            return Response({'code': 'validation_error', 'detail': 'Champ inconnu.',
                             'fields': {k: ['Champ inconnu.'] for k in unknown}}, status=400)
        extract = str(request.data.get('extract', 'true')).lower() in ('1', 'true', 'yes', 'on')
        cv, extraction = services.import_cv(self.profile, request.FILES.get('file'),
                                            title=request.data.get('title', ''), extract=extract)
        return Response({'cv': self.get_serializer(cv).data,
                         'extraction': s.ExtractionSerializer(extraction).data if extraction else None},
                        status=status.HTTP_201_CREATED)

    def perform_destroy(self, instance):
        services.delete_cv(instance)

    @extend_schema(request=s.JobRefSerializer, responses={200: inline_serializer('TargetedCVProposal', {
        'headline': serializers.CharField(), 'summary': serializers.CharField(),
        'featured_skills': serializers.ListField(child=serializers.CharField()),
        'advice': serializers.ListField(child=serializers.CharField()), 'match': serializers.DictField(),
        'method': serializers.ChoiceField(choices=AI_METHODS)})})
    @action(detail=False, methods=['post'], throttle_classes=[AIThrottle])
    def targeted(self, request):
        """Proposition de ciblage du CV pour une offre ; après relecture : POST /me/cvs/generate/ avec job_id."""
        from kenno.ai.tools import targeted_cv
        data = s.JobRefSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        return Response(targeted_cv(self.profile, _job(data.validated_data['job_id'], request.user), request.user))

    @extend_schema(request=s.GenerateCVSerializer, responses={201: s.CVSerializer})
    @action(detail=False, methods=['post'])
    def generate(self, request):
        data = s.GenerateCVSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        values = dict(data.validated_data)
        job_id = values.pop('job_id', None)
        values['target_job'] = _job(job_id, request.user) if job_id else None
        cv = services.generate_cv(self.profile, **values)
        return Response(self.get_serializer(cv).data, status=status.HTTP_201_CREATED)

    @extend_schema(request=None, responses={200: s.CVSerializer})
    @action(detail=True, methods=['post'])
    def main(self, request, pk=None):
        return Response(self.get_serializer(services.set_main_cv(self.get_object())).data)

    @extend_schema(request=None, responses={201: s.CVSerializer})
    @action(detail=True, methods=['post'])
    def duplicate(self, request, pk=None):
        return Response(self.get_serializer(services.duplicate_cv(self.get_object())).data, status=201)

    @extend_schema(responses={200: dict})
    @action(detail=True, methods=['get'])
    def file(self, request, pk=None):
        """Lien signé (15 min) vers le fichier : `?download=0` pour l'aperçu dans l'app."""
        cv = self.get_object()
        if cv.kind != CV.Kind.UPLOADED and services.cv_is_stale(cv):
            services.regenerate_cv(cv)
        if cv.file is None:
            raise Http404
        download = request.query_params.get('download', '1') != '0'
        return Response({'url': files.signed_url(cv.file, request, download=download),
                         'name': cv.file.original_name, 'mime_type': cv.file.mime_type})

    @extend_schema(request=None, responses={200: s.ShareLinkSerializer(many=True)})
    @action(detail=True, methods=['get', 'post'], url_path='share-links')
    def share_links(self, request, pk=None):
        cv = self.get_object()
        if request.method == 'POST':
            link = services.create_share_link(cv)
            return Response(s.ShareLinkSerializer(link).data, status=201)
        return Response(s.ShareLinkSerializer(cv.share_links.order_by('-created_at'), many=True).data)


class ShareLinkRevokeView(CandidateMixin, APIView):
    @extend_schema(responses={204: None})
    def delete(self, request, token):
        from django.utils import timezone
        updated = CVShareLink.objects.filter(token=token, cv__profile=self.profile, revoked_at__isnull=True).update(
            revoked_at=timezone.now())
        if not updated:
            raise Http404
        return Response(status=204)


class PublicSharedCVView(APIView):
    """Lien de partage public : renvoie un lien signé court vers le CV (le lien expire et se révoque)."""
    permission_classes = [AllowAny]
    authentication_classes = []

    @extend_schema(responses={200: dict})
    def get(self, request, token):
        link = services.open_share_link(token)
        cv = link.cv
        return Response({'title': cv.title, 'owner': cv.profile.user.first_name, 'expires_at': link.expires_at,
                         'url': files.signed_url(cv.file, request, download=False)})


# ------------------------------------------------------------------ lecture de CV
class ExtractionViewSet(CandidateMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    serializer_class = s.ExtractionSerializer

    def get_queryset(self):
        if self.fake():
            return CVExtraction.objects.none()
        return self.profile.extractions.all()

    @extend_schema(request={'application/json': {'type': 'object', 'properties': {'cv': {'type': 'string'}}}},
                   responses={201: s.ExtractionSerializer})
    def create(self, request):
        cv = self.profile.cvs.filter(pk=request.data.get('cv')).first()
        if cv is None:
            return Response({'code': 'validation_error', 'detail': 'CV introuvable.', 'fields': {'cv': ['CV introuvable.']}},
                            status=400)
        with transaction.atomic():
            extraction = services.start_extraction(self.profile, cv)
        return Response(self.get_serializer(extraction).data, status=201)

    @extend_schema(request=s.ConfirmExtractionSerializer, responses={200: s.ProfileSerializer})
    @action(detail=True, methods=['post'])
    def confirm(self, request, pk=None):
        data = s.ConfirmExtractionSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        profile = services.confirm_extraction(self.get_object(), data.validated_data)
        return Response(s.ProfileSerializer(profile, context={'request': request}).data)

    @extend_schema(request=None, responses={204: None})
    @action(detail=True, methods=['post'])
    def discard(self, request, pk=None):
        ex = self.get_object()
        if ex.status in (CVExtraction.Status.READY, CVExtraction.Status.FAILED, CVExtraction.Status.PENDING):
            ex.status = CVExtraction.Status.DISCARDED
            ex.save(update_fields=['status', 'updated_at'])
        return Response(status=204)


# ------------------------------------------------------------------ lettres
class LetterViewSet(CandidateMixin, viewsets.ModelViewSet):
    serializer_class = s.LetterSerializer
    http_method_names = ['get', 'post', 'patch', 'delete']

    def get_queryset(self):
        if self.fake():
            return CoverLetter.objects.none()
        qs = self.profile.letters.all()
        archived = self.request.query_params.get('archived')
        if archived in ('true', 'false'):
            qs = qs.filter(archived=archived == 'true')
        return qs

    def perform_create(self, serializer):
        job_id = serializer.validated_data.pop('target_job_id', None)
        job = _job(job_id, self.request.user) if job_id else None
        serializer.save(profile=self.profile, target_job=job,
                        kind=CoverLetter.Kind.ADAPTED if job else CoverLetter.Kind.MANUAL)

    def perform_update(self, serializer):
        job_id = serializer.validated_data.pop('target_job_id', None)
        if job_id:
            serializer.save(target_job=_job(job_id, self.request.user))
        else:
            serializer.save()

    @extend_schema(request=s.AdaptLetterSerializer, responses={200: inline_serializer('LetterProposal', {
        'title': serializers.CharField(), 'body': serializers.CharField(),
        'method': serializers.ChoiceField(choices=AI_METHODS)})})
    @action(detail=False, methods=['post'], throttle_classes=[AIThrottle])
    def adapt(self, request):
        """Proposition de lettre adaptée à une offre (à relire, puis enregistrer avec POST /me/letters/)."""
        from kenno.ai.tools import adapt_letter
        data = s.AdaptLetterSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        job = _job(data.validated_data['job_id'], request.user)
        base = data.validated_data.get('text', '')
        if not base and data.validated_data.get('letter_id'):
            base = get_object_or_404(self.profile.letters, pk=data.validated_data['letter_id']).body
        if not base:
            main = self.profile.letters.filter(is_main=True).first()
            base = main.body if main else ''
        if not base:
            return Response({'code': 'validation_error', 'detail': 'Aucune lettre de départ.',
                             'fields': {'letter_id': ['Choisissez une lettre ou collez un texte.']}}, status=400)
        return Response(adapt_letter(self.profile, job, base, request.user))

    @extend_schema(request=None, responses={200: s.LetterSerializer})
    @action(detail=True, methods=['post'])
    def main(self, request, pk=None):
        return Response(self.get_serializer(services.set_main_letter(self.get_object())).data)

    @extend_schema(request=None, responses={200: s.LetterSerializer})
    @action(detail=True, methods=['post'])
    def archive(self, request, pk=None):
        letter = self.get_object()
        letter.archived = not letter.archived
        if letter.archived:
            letter.is_main = False
        letter.save(update_fields=['archived', 'is_main', 'updated_at'])
        return Response(self.get_serializer(letter).data)

    @extend_schema(request=None, responses={201: s.LetterSerializer})
    @action(detail=True, methods=['post'])
    def duplicate(self, request, pk=None):
        src = self.get_object()
        copy = CoverLetter.objects.create(profile=self.profile, title=f'{src.title} (copie)'[:200], body=src.body,
                                          kind=src.kind, tags=src.tags)
        return Response(self.get_serializer(copy).data, status=201)

    @extend_schema(request={'application/json': {'type': 'object', 'properties': {'template': {'type': 'string'}}}},
                   responses={201: s.LetterSerializer})
    @action(detail=False, methods=['post'], url_path='from-template')
    def from_template(self, request):
        letter = services.letter_from_template(self.profile, request.data.get('template', ''))
        return Response(self.get_serializer(letter).data, status=201)


class LetterTemplatesView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    @extend_schema(responses={200: s.LetterTemplateSerializer(many=True)})
    def get(self, request):
        return Response(s.LetterTemplateSerializer(LetterTemplate.objects.filter(active=True), many=True).data)
