"""Contrats de l'API candidature côté candidat."""
from rest_framework import serializers

from kenno.candidates.models import CV, CoverLetter
from kenno.core import files
from kenno.core.api.serializers import StrictModelSerializer, StrictSerializer

from ..models import Application, ApplicationDraft, ApplicationEvent, Interview, Offer


def _job_brief(job, request):
    from kenno.jobs.api.serializers import CompanyBrief
    return {'id': str(job.pk), 'title': job.title, 'company': CompanyBrief(context={'request': request})
            .to_representation(job), 'city': job.city.name if job.city_id else job.location_label,
            'contract_type': job.contract_type, 'work_mode': job.work_mode, 'status': job.status}


def _file(stored, request):
    if not stored:
        return None
    return {'name': stored.original_name, 'mime_type': stored.mime_type, 'size': stored.size,
            'url': files.signed_url(stored, request)}


class DraftSerializer(StrictModelSerializer):
    cv = serializers.PrimaryKeyRelatedField(queryset=CV.objects.all(), allow_null=True, required=False)
    letter = serializers.PrimaryKeyRelatedField(queryset=CoverLetter.objects.all(), allow_null=True, required=False)
    attachments = serializers.SerializerMethodField()
    job = serializers.SerializerMethodField()

    class Meta:
        model = ApplicationDraft
        fields = ['id', 'job', 'cv', 'letter', 'letter_text', 'answers', 'share_profile', 'step', 'attachments',
                  'updated_at']
        read_only_fields = ['id', 'job', 'attachments', 'updated_at']

    def get_attachments(self, d) -> list[dict]:
        request = self.context.get('request')
        return [{'id': str(f.pk), **_file(f, request)} for f in d.attachments.all()]

    def get_job(self, d) -> dict:
        return _job_brief(d.job, self.context.get('request'))

    def validate_answers(self, value):
        if not isinstance(value, dict):
            raise serializers.ValidationError('Objet {question_id: réponse} attendu.')
        return value


class EventSerializer(serializers.ModelSerializer):
    class Meta:
        model = ApplicationEvent
        fields = ['id', 'kind', 'label', 'data', 'created_at']


class ApplicationListSerializer(serializers.ModelSerializer):
    job = serializers.SerializerMethodField()
    next_interview = serializers.SerializerMethodField()
    can_relaunch = serializers.SerializerMethodField()

    class Meta:
        model = Application
        fields = ['id', 'job', 'kind', 'status', 'match_score', 'submitted_at', 'viewed_at', 'created_at', 'updated_at',
                  'next_interview', 'can_relaunch', 'last_relaunch_at']

    def get_job(self, a) -> dict:
        return _job_brief(a.job, self.context.get('request'))

    def get_next_interview(self, a) -> dict | None:
        from django.utils import timezone

        from ..interviews import UPCOMING
        i = next((i for i in a.interviews.all() if i.status in UPCOMING and i.starts_at > timezone.now()), None)
        return {'id': str(i.pk), 'starts_at': i.starts_at, 'mode': i.mode, 'status': i.status} if i else None

    def get_can_relaunch(self, a) -> bool:
        from django.utils import timezone

        from ..services import RELAUNCH_DELAY
        last = a.last_relaunch_at or a.submitted_at
        return bool(a.kind == 'internal' and a.status in ('sent', 'viewed', 'in_review') and last
                    and timezone.now() - last >= RELAUNCH_DELAY)


class ApplicationDetailSerializer(ApplicationListSerializer):
    events = serializers.SerializerMethodField()
    cv = serializers.SerializerMethodField()
    attachments = serializers.SerializerMethodField()
    conversation_id = serializers.SerializerMethodField()
    apply_url = serializers.SerializerMethodField()

    class Meta(ApplicationListSerializer.Meta):
        fields = ApplicationListSerializer.Meta.fields + [
            'events', 'cv', 'cv_title', 'letter_text', 'answers', 'attachments', 'share_profile',
            'candidate_note', 'withdraw_reason', 'withdrawn_at', 'conversation_id', 'apply_url']

    def get_events(self, a) -> list[dict]:
        qs = a.events.exclude(visibility=ApplicationEvent.Visibility.RECRUITER)
        return EventSerializer(qs, many=True).data

    def get_cv(self, a) -> dict | None:
        return _file(a.cv_file, self.context.get('request'))

    def get_attachments(self, a) -> list[dict]:
        request = self.context.get('request')
        return [_file(att.file, request) for att in a.attachments.select_related('file')]

    def get_conversation_id(self, a) -> str | None:
        conv = getattr(a, 'conversation', None)
        return str(conv.pk) if conv else None

    def get_apply_url(self, a) -> str | None:
        return a.job.apply_url or None if a.kind == 'external' else None


class SubmitSerializer(StrictSerializer):
    job_id = serializers.UUIDField()
    source = serializers.CharField(max_length=30, required=False)


class ExternalSerializer(StrictSerializer):
    job_id = serializers.UUIDField()


class NoteSerializer(StrictSerializer):
    candidate_note = serializers.CharField(allow_blank=True, max_length=5000)


class RelaunchSerializer(StrictSerializer):
    message = serializers.CharField(required=False, allow_blank=True, max_length=2000)


class WithdrawSerializer(StrictSerializer):
    reason = serializers.CharField(max_length=300)


class DuplicateSerializer(StrictSerializer):
    job_id = serializers.UUIDField()


class InterviewSerializer(serializers.ModelSerializer):
    job = serializers.SerializerMethodField()
    application_id = serializers.UUIDField(source='application.id', read_only=True)
    interviewers = serializers.SerializerMethodField()
    conversation_id = serializers.SerializerMethodField()

    class Meta:
        model = Interview
        fields = ['id', 'application_id', 'job', 'title', 'starts_at', 'duration_minutes', 'mode', 'location',
                  'video_url', 'phone', 'instructions', 'status', 'cancel_reason', 'cancelled_by',
                  'reschedule_note', 'reschedule_slots', 'interviewers', 'conversation_id']

    def get_job(self, i) -> dict:
        return _job_brief(i.application.job, self.context.get('request'))

    def get_interviewers(self, i) -> list[dict]:
        out = []
        for u in i.interviewers.all():
            m = u.memberships.filter(status='active').first()
            out.append({'name': u.full_name, 'title': m.title if m else ''})
        return out

    def get_conversation_id(self, i) -> str | None:
        conv = getattr(i.application, 'conversation', None)
        return str(conv.pk) if conv else None


class CancelSerializer(StrictSerializer):
    reason = serializers.CharField(max_length=300)


class SlotSerializer(serializers.Serializer):
    start = serializers.DateTimeField()
    end = serializers.DateTimeField()


class RescheduleSerializer(StrictSerializer):
    note = serializers.CharField(required=False, allow_blank=True, max_length=2000)
    slots = SlotSerializer(many=True, required=False)


class OfferSerializer(serializers.ModelSerializer):
    job = serializers.SerializerMethodField()
    application_id = serializers.UUIDField(source='application.id', read_only=True)
    pdf_url = serializers.SerializerMethodField()

    class Meta:
        model = Offer
        fields = ['id', 'application_id', 'job', 'job_title', 'contract_type', 'salary', 'salary_period',
                  'start_date', 'deadline', 'location', 'conditions', 'status', 'sent_at', 'responded_at',
                  'response_note', 'pdf_url']

    def get_job(self, o) -> dict:
        return _job_brief(o.application.job, self.context.get('request'))

    def get_pdf_url(self, o) -> str | None:
        return files.signed_url(o.pdf, self.context.get('request')) if o.pdf_id else None


class RespondSerializer(StrictSerializer):
    accept = serializers.BooleanField()
    note = serializers.CharField(required=False, allow_blank=True, max_length=2000)
