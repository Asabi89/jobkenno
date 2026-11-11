"""
API candidat : /api/v1/applications/ (brouillons, envoi, suivi, externes), /api/v1/interviews/, /api/v1/offers/.
Tout est limité aux objets du candidat connecté.
"""
from django.db.models import Prefetch
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, OpenApiTypes, extend_schema
from rest_framework import status
from rest_framework.generics import ListAPIView
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from kenno.candidates.api.views import IsCandidate
from kenno.core.api.pagination import Pagination
from kenno.core.api.throttles import AIThrottle
from kenno.jobs.models import Job

from .. import interviews as iv
from .. import services
from ..interviews import UPCOMING
from ..models import Application, ApplicationDraft, Interview, Offer
from . import serializers as s


def my_applications(user):
    return (Application.objects.filter(candidate=user)
            .select_related('job__company', 'job__city', 'company', 'cv_file', 'conversation')
            .prefetch_related(Prefetch('interviews', queryset=Interview.objects.order_by('starts_at'))))


# ------------------------------------------------------------------ brouillons
class DraftView(APIView):
    """Brouillon de candidature pour une offre (créé à la première ouverture du parcours)."""
    permission_classes = [IsCandidate]

    def _draft(self, request, job_id):
        job = services.open_job(job_id, request.user)
        return services.get_draft(request.user, job)

    @extend_schema(responses={200: s.DraftSerializer})
    def get(self, request, job_id):
        return Response(s.DraftSerializer(self._draft(request, job_id), context={'request': request}).data)

    @extend_schema(request=s.DraftSerializer, responses={200: s.DraftSerializer})
    def patch(self, request, job_id):
        draft = self._draft(request, job_id)
        data = s.DraftSerializer(draft, data=request.data, partial=True, context={'request': request})
        data.is_valid(raise_exception=True)
        services.check_owned(request.user, data.validated_data.get('cv'), data.validated_data.get('letter'))
        data.save()
        return Response(data.data)

    @extend_schema(responses={204: None})
    def delete(self, request, job_id):
        ApplicationDraft.objects.filter(candidate=request.user, job_id=job_id).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class DraftAttachmentsView(APIView):
    permission_classes = [IsCandidate]
    parser_classes = [MultiPartParser]
    throttle_scope = 'upload'

    @extend_schema(request={'multipart/form-data': {'type': 'object', 'properties': {
        'file': {'type': 'string', 'format': 'binary'}}}}, responses={201: s.DraftSerializer})
    def post(self, request, job_id):
        draft = services.get_draft(request.user, services.open_job(job_id, request.user))
        services.add_draft_attachment(draft, request.FILES.get('file'))
        return Response(s.DraftSerializer(draft, context={'request': request}).data, status=status.HTTP_201_CREATED)


class DraftAttachmentView(APIView):
    permission_classes = [IsCandidate]

    @extend_schema(responses={204: None})
    def delete(self, request, job_id, file_id):
        draft = get_object_or_404(ApplicationDraft, candidate=request.user, job_id=job_id)
        stored = get_object_or_404(draft.attachments, pk=file_id)
        draft.attachments.remove(stored)
        stored.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class DraftsView(ListAPIView):
    """Candidatures commencées et non envoyées (« à finir »)."""
    permission_classes = [IsCandidate]
    serializer_class = s.DraftSerializer

    def get_queryset(self):
        if getattr(self, 'swagger_fake_view', False):
            return ApplicationDraft.objects.none()
        return (ApplicationDraft.objects.filter(candidate=self.request.user, job__status=Job.Status.PUBLISHED)
                .select_related('job__company', 'job__city').order_by('-updated_at'))


# ------------------------------------------------------------------ candidatures
class ApplicationsView(APIView):
    permission_classes = [IsCandidate]

    @extend_schema(parameters=[OpenApiParameter('status', str, description='Statuts séparés par des virgules'),
                               OpenApiParameter('page', int)],
                   responses={200: s.ApplicationListSerializer(many=True)})
    def get(self, request):
        qs = my_applications(request.user)
        wanted = [v for v in request.query_params.get('status', '').split(',') if v in Application.Status.values]
        if wanted:
            qs = qs.filter(status__in=wanted)
        pager = Pagination()
        page = pager.paginate_queryset(qs, request, view=self)
        response = pager.get_paginated_response(
            s.ApplicationListSerializer(page, many=True, context={'request': request}).data)
        counts = {}
        for row in Application.objects.filter(candidate=request.user).values_list('status', flat=True):
            counts[row] = counts.get(row, 0) + 1
        response.data['counts'] = counts
        return response

    @extend_schema(request=s.SubmitSerializer, responses={201: s.ApplicationDetailSerializer})
    def post(self, request):
        data = s.SubmitSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        job = services.open_job(data.validated_data['job_id'], request.user)
        app = services.submit(request.user, job, source=data.validated_data.get('source', 'kenno'))
        return Response(s.ApplicationDetailSerializer(my_applications(request.user).get(pk=app.pk),
                                                      context={'request': request}).data,
                        status=status.HTTP_201_CREATED)


class ApplicationMixin:
    permission_classes = [IsCandidate]

    def application(self, request, pk):
        return get_object_or_404(my_applications(request.user), pk=pk)

    def detail(self, request, app, code=status.HTTP_200_OK):
        app = my_applications(request.user).get(pk=app.pk)
        return Response(s.ApplicationDetailSerializer(app, context={'request': request}).data, status=code)


class ApplicationView(ApplicationMixin, APIView):
    @extend_schema(responses={200: s.ApplicationDetailSerializer})
    def get(self, request, pk):
        return self.detail(request, self.application(request, pk))


class ApplicationNoteView(ApplicationMixin, APIView):
    @extend_schema(request=s.NoteSerializer, responses={200: s.ApplicationDetailSerializer})
    def patch(self, request, pk):
        app = self.application(request, pk)
        data = s.NoteSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        app.candidate_note = data.validated_data['candidate_note']
        app.save(update_fields=['candidate_note', 'updated_at'])
        return self.detail(request, app)


class RelaunchView(ApplicationMixin, APIView):
    @extend_schema(request=s.RelaunchSerializer, responses={200: s.ApplicationDetailSerializer})
    def post(self, request, pk):
        data = s.RelaunchSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        return self.detail(request, services.relaunch(self.application(request, pk),
                                                      data.validated_data.get('message', '')))


class WithdrawView(ApplicationMixin, APIView):
    @extend_schema(request=s.WithdrawSerializer, responses={200: s.ApplicationDetailSerializer})
    def post(self, request, pk):
        data = s.WithdrawSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        return self.detail(request, services.withdraw(self.application(request, pk), data.validated_data['reason']))


class DuplicateView(ApplicationMixin, APIView):
    @extend_schema(request=s.DuplicateSerializer, responses={201: s.DraftSerializer})
    def post(self, request, pk):
        data = s.DuplicateSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        job = services.open_job(data.validated_data['job_id'], request.user)
        draft = services.duplicate_to_draft(self.application(request, pk), job)
        return Response(s.DraftSerializer(draft, context={'request': request}).data, status=status.HTTP_201_CREATED)


class ExternalView(ApplicationMixin, APIView):
    """Offre externe ouverte : suivi « à finaliser » (idempotent)."""

    @extend_schema(request=s.ExternalSerializer, responses={201: s.ApplicationDetailSerializer})
    def post(self, request):
        data = s.ExternalSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        job = services.open_job(data.validated_data['job_id'], request.user)
        app, created = services.start_external(request.user, job)
        return self.detail(request, app, status.HTTP_201_CREATED if created else status.HTTP_200_OK)


class ExternalConfirmView(ApplicationMixin, APIView):
    @extend_schema(request=None, responses={200: s.ApplicationDetailSerializer})
    def post(self, request, pk):
        return self.detail(request, services.confirm_external(self.application(request, pk)))


class ExternalDiscardView(ApplicationMixin, APIView):
    """« Je n'ai finalement pas postulé » : le suivi disparaît."""

    @extend_schema(responses={204: None})
    def delete(self, request, pk):
        app = self.application(request, pk)
        if app.status != Application.Status.TO_FINALIZE:
            return Response({'code': 'conflict', 'detail': 'Seule une candidature à finaliser peut être retirée '
                                                           'ainsi.'}, status=409)
        app.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


# ------------------------------------------------------------------ entretiens
class InterviewsView(APIView):
    permission_classes = [IsCandidate]

    @extend_schema(parameters=[OpenApiParameter('when', str, enum=['upcoming', 'past', 'cancelled']),
                               OpenApiParameter('month', str, description='AAAA-MM (vue calendrier)')],
                   responses={200: s.InterviewSerializer(many=True)})
    def get(self, request):
        qs = iv.candidate_interviews(request.user).prefetch_related('interviewers')
        when, now = request.query_params.get('when'), timezone.now()
        if when == 'upcoming':
            qs = qs.filter(status__in=UPCOMING, starts_at__gt=now)
        elif when == 'past':
            qs = qs.exclude(status=Interview.Status.CANCELLED).filter(starts_at__lte=now).order_by('-starts_at')
        elif when == 'cancelled':
            qs = qs.filter(status=Interview.Status.CANCELLED).order_by('-starts_at')
        month = request.query_params.get('month', '')
        if len(month) == 7 and month[4] == '-' and month.replace('-', '').isdigit():
            qs = qs.filter(starts_at__year=int(month[:4]), starts_at__month=int(month[5:]))
        return Response(s.InterviewSerializer(qs[:200], many=True, context={'request': request}).data)


class InterviewMixin:
    permission_classes = [IsCandidate]

    def interview(self, request, pk):
        return get_object_or_404(iv.candidate_interviews(request.user), pk=pk)

    def out(self, request, interview):
        return Response(s.InterviewSerializer(interview, context={'request': request}).data)


class InterviewView(InterviewMixin, APIView):
    @extend_schema(responses={200: s.InterviewSerializer})
    def get(self, request, pk):
        return self.out(request, self.interview(request, pk))


class InterviewConfirmView(InterviewMixin, APIView):
    @extend_schema(request=None, responses={200: s.InterviewSerializer})
    def post(self, request, pk):
        return self.out(request, iv.confirm(self.interview(request, pk)))


class InterviewCancelView(InterviewMixin, APIView):
    @extend_schema(request=s.CancelSerializer, responses={200: s.InterviewSerializer})
    def post(self, request, pk):
        data = s.CancelSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        return self.out(request, iv.cancel(self.interview(request, pk), data.validated_data['reason']))


class InterviewRescheduleView(InterviewMixin, APIView):
    @extend_schema(request=s.RescheduleSerializer, responses={200: s.InterviewSerializer})
    def post(self, request, pk):
        data = s.RescheduleSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        slots = [{'start': sl['start'].isoformat(), 'end': sl['end'].isoformat()}
                 for sl in data.validated_data.get('slots', [])]
        return self.out(request, iv.request_reschedule(self.interview(request, pk),
                                                       data.validated_data.get('note', ''), slots))


class InterviewPrepView(InterviewMixin, APIView):
    """Fiche « préparer mon entretien » : proposition (IA ou règles) gardée sur l'entretien, régénérable."""

    def get_throttles(self):
        return [AIThrottle()] if self.request.method == 'POST' else []

    @extend_schema(responses={200: OpenApiTypes.OBJECT})
    def get(self, request, pk):
        interview = self.interview(request, pk)
        if not interview.prep:
            return self._build(request, interview)
        return Response(interview.prep)

    @extend_schema(request=None, responses={200: OpenApiTypes.OBJECT})
    def post(self, request, pk):
        return self._build(request, self.interview(request, pk))

    def _build(self, request, interview):
        from kenno.ai.tools import interview_prep
        interview.prep = {**interview_prep(interview, request.user), 'generated_at': timezone.now().isoformat()}
        interview.save(update_fields=['prep', 'updated_at'])
        return Response(interview.prep)


class InterviewICSView(InterviewMixin, APIView):
    @extend_schema(responses={(200, 'text/calendar'): OpenApiTypes.STR})
    def get(self, request, pk):
        response = HttpResponse(iv.ics(self.interview(request, pk)), content_type='text/calendar; charset=utf-8')
        response['Content-Disposition'] = 'attachment; filename="entretien-kenno.ics"'
        return response


# ------------------------------------------------------------------ offres d'embauche
class OffersView(APIView):
    permission_classes = [IsCandidate]

    @extend_schema(responses={200: s.OfferSerializer(many=True)})
    def get(self, request):
        return Response(s.OfferSerializer(iv.candidate_offers(request.user), many=True,
                                          context={'request': request}).data)


class OfferView(APIView):
    permission_classes = [IsCandidate]

    @extend_schema(responses={200: s.OfferSerializer})
    def get(self, request, pk):
        offer = get_object_or_404(iv.candidate_offers(request.user), pk=pk)
        return Response(s.OfferSerializer(offer, context={'request': request}).data)


class OfferRespondView(APIView):
    permission_classes = [IsCandidate]

    @extend_schema(request=s.RespondSerializer, responses={200: s.OfferSerializer})
    def post(self, request, pk):
        offer = get_object_or_404(iv.candidate_offers(request.user), pk=pk)
        data = s.RespondSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        offer = iv.respond_offer(offer, data.validated_data['accept'], data.validated_data.get('note', ''))
        return Response(s.OfferSerializer(offer, context={'request': request}).data)
