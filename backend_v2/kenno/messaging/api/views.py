"""
Messagerie côté candidat (/api/v1/conversations/). Le côté recruteur réutilise les mêmes services sous
/api/v1/recruit/ (lot recruteur).
"""
from django.db import transaction
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers, status
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from kenno.candidates.api.views import IsCandidate
from kenno.core import files
from kenno.core.api.pagination import Pagination
from kenno.core.api.serializers import StrictModelSerializer, StrictSerializer

from .. import services
from ..models import Conversation, ConversationReport, Message, Side


class ConversationSerializer(serializers.ModelSerializer):
    company = serializers.SerializerMethodField()
    job = serializers.SerializerMethodField()
    unread = serializers.SerializerMethodField()
    archived = serializers.BooleanField(source='candidate_archived')
    muted = serializers.BooleanField(source='candidate_muted')
    application_id = serializers.UUIDField(allow_null=True)

    class Meta:
        model = Conversation
        fields = ['id', 'company', 'job', 'application_id', 'last_message_at', 'last_message_preview', 'unread',
                  'archived', 'muted', 'closed']

    def get_company(self, c) -> dict:
        return {'slug': c.company.slug, 'name': c.company.name,
                'phone': c.company.phone or None,
                'logo_url': files.signed_url(c.company.logo, self.context.get('request'), download=False)
                if c.company.logo_id else None}

    def get_job(self, c) -> dict | None:
        return {'id': str(c.job_id), 'title': c.job.title} if c.job_id else None

    def get_unread(self, c) -> bool:
        return services.is_unread_for(c, Side.CANDIDATE)


class MessageSerializer(serializers.ModelSerializer):
    mine = serializers.SerializerMethodField()
    author_name = serializers.SerializerMethodField()
    attachment = serializers.SerializerMethodField()

    class Meta:
        model = Message
        fields = ['id', 'side', 'kind', 'body', 'data', 'attachment', 'mine', 'author_name', 'created_at']

    def get_mine(self, m) -> bool:
        return m.side == Side.CANDIDATE

    def get_author_name(self, m) -> str:
        if m.side == Side.SYSTEM:
            return 'Kenno'
        if m.side == Side.RECRUITER:
            return m.author.full_name if m.author_id else m.conversation.company.name
        return m.author.full_name if m.author_id else ''

    def get_attachment(self, m) -> dict | None:
        f = m.attachment
        if not f:
            return None
        return {'name': f.original_name, 'mime_type': f.mime_type, 'size': f.size,
                'url': files.signed_url(f, self.context.get('request'))}


class SendSerializer(StrictSerializer):
    body = serializers.CharField(required=False, allow_blank=True, max_length=5000)
    file = serializers.FileField(required=False)


class UpdateSerializer(StrictModelSerializer):
    archived = serializers.BooleanField(source='candidate_archived', required=False)
    muted = serializers.BooleanField(source='candidate_muted', required=False)

    class Meta:
        model = Conversation
        fields = ['archived', 'muted']


class ConversationReportSerializer(StrictSerializer):
    reason = serializers.ChoiceField(choices=['spam', 'harassment', 'scam', 'inappropriate', 'other'])
    detail = serializers.CharField(required=False, allow_blank=True, max_length=2000)
    block = serializers.BooleanField(default=False, help_text='Fermer la conversation (plus de messages).')


def my_conversations(user):
    return Conversation.objects.filter(candidate=user).select_related('company__logo', 'job')


class ConversationsView(APIView):
    permission_classes = [IsCandidate]

    @extend_schema(parameters=[OpenApiParameter('archived', bool), OpenApiParameter('unread', bool),
                               OpenApiParameter('page', int)],
                   responses={200: ConversationSerializer(many=True)})
    def get(self, request):
        qs = my_conversations(request.user).filter(
            candidate_archived=request.query_params.get('archived') == 'true')
        if request.query_params.get('unread') == 'true':
            qs = [c for c in qs if services.is_unread_for(c, Side.CANDIDATE)]
        pager = Pagination()
        page = pager.paginate_queryset(qs, request, view=self)
        return pager.get_paginated_response(ConversationSerializer(page, many=True,
                                                                   context={'request': request}).data)


class ConversationView(APIView):
    permission_classes = [IsCandidate]

    @extend_schema(responses={200: ConversationSerializer})
    def get(self, request, pk):
        conv = get_object_or_404(my_conversations(request.user), pk=pk)
        return Response(ConversationSerializer(conv, context={'request': request}).data)

    @extend_schema(request=UpdateSerializer, responses={200: ConversationSerializer})
    def patch(self, request, pk):
        conv = get_object_or_404(my_conversations(request.user), pk=pk)
        data = UpdateSerializer(conv, data=request.data, partial=True)
        data.is_valid(raise_exception=True)
        data.save()
        return Response(ConversationSerializer(conv, context={'request': request}).data)


class MessagesView(APIView):
    """Historique complet, du plus ancien au plus récent ; `?before=<id>` charge la page précédente."""
    permission_classes = [IsCandidate]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    @extend_schema(parameters=[OpenApiParameter('before', str), OpenApiParameter('limit', int)],
                   responses={200: MessageSerializer(many=True)})
    def get(self, request, pk):
        conv = get_object_or_404(my_conversations(request.user), pk=pk)
        qs = conv.messages.select_related('author', 'attachment', 'conversation__company')
        before = request.query_params.get('before')
        if before:
            pivot = conv.messages.filter(pk=before).first()
            if pivot:
                qs = qs.filter(created_at__lt=pivot.created_at)
        try:
            limit = min(max(int(request.query_params.get('limit', 50)), 1), 200)
        except ValueError:
            limit = 50
        page = list(qs.order_by('-created_at')[:limit])[::-1]
        services.mark_read(conv, Side.CANDIDATE)
        return Response(MessageSerializer(page, many=True, context={'request': request}).data)

    @extend_schema(request={'multipart/form-data': SendSerializer, 'application/json': SendSerializer},
                   responses={201: MessageSerializer})
    def post(self, request, pk):
        conv = get_object_or_404(my_conversations(request.user), pk=pk)
        data = SendSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        body, upload = data.validated_data.get('body', '').strip(), data.validated_data.get('file')
        if not body and not upload:
            return Response({'code': 'validation_error', 'detail': 'Message vide.',
                             'fields': {'body': ['Écrivez un message ou joignez un fichier.']}}, status=400)
        with transaction.atomic():
            attachment = files.store(upload, 'message', owner=request.user) if upload else None
            message = services.post(conv, Side.CANDIDATE, body, author=request.user, attachment=attachment)
        return Response(MessageSerializer(message, context={'request': request}).data,
                        status=status.HTTP_201_CREATED)


class ReadView(APIView):
    permission_classes = [IsCandidate]

    @extend_schema(request=None, responses={204: None})
    def post(self, request, pk):
        services.mark_read(get_object_or_404(my_conversations(request.user), pk=pk), Side.CANDIDATE)
        return Response(status=status.HTTP_204_NO_CONTENT)


class ReportView(APIView):
    permission_classes = [IsCandidate]

    @extend_schema(request=ConversationReportSerializer, responses={201: None})
    def post(self, request, pk):
        conv = get_object_or_404(my_conversations(request.user), pk=pk)
        data = ConversationReportSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        ConversationReport.objects.create(conversation=conv, reporter=request.user,
                                          reason=data.validated_data['reason'],
                                          detail=data.validated_data.get('detail', ''))
        if data.validated_data['block']:
            conv.closed, conv.candidate_archived = True, True
            conv.save(update_fields=['closed', 'candidate_archived', 'updated_at'])
        return Response({'detail': 'Signalement transmis à l’équipe Kenno.'}, status=status.HTTP_201_CREATED)
