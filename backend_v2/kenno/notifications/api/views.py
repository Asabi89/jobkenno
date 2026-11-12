"""Flux de notifications et pastilles (/api/v1/notifications/, /api/v1/me/badges/)."""
from drf_spectacular.utils import OpenApiParameter, extend_schema, inline_serializer
from rest_framework import serializers
from rest_framework.generics import ListAPIView
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from kenno.accounts.models import NOTIFICATION_TYPES
from kenno.core.api.pagination import Pagination
from kenno.core.api.serializers import StrictSerializer

from .. import services
from ..badges import badges_for
from ..models import Notification


class NotificationOut(serializers.ModelSerializer):
    class Meta:
        model = Notification
        fields = ['id', 'type', 'title', 'body', 'target', 'target_id', 'data', 'read_at', 'created_at']


class ReadIn(StrictSerializer):
    ids = serializers.ListField(child=serializers.UUIDField(), required=False,
                                help_text='Sans `ids`, tout est marqué lu.')


class NotificationsView(ListAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = NotificationOut
    pagination_class = Pagination

    def get_queryset(self):
        if getattr(self, 'swagger_fake_view', False):
            return Notification.objects.none()
        qs = Notification.objects.filter(user=self.request.user)
        type_ = self.request.query_params.get('type')
        if type_ in NOTIFICATION_TYPES:
            qs = qs.filter(type=type_)
        if self.request.query_params.get('unread') == 'true':
            qs = qs.filter(read_at__isnull=True)
        return qs

    @extend_schema(parameters=[OpenApiParameter('type', str, enum=list(NOTIFICATION_TYPES)),
                               OpenApiParameter('unread', bool)])
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)


class ReadView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(request=ReadIn, responses={200: inline_serializer('ReadResult', {
        'updated': serializers.IntegerField()})})
    def post(self, request):
        data = ReadIn(data=request.data)
        data.is_valid(raise_exception=True)
        return Response({'updated': services.mark_read(request.user, data.validated_data.get('ids'))})


class BadgesView(APIView):
    permission_classes = [IsAuthenticated]

    @extend_schema(responses={200: {'type': 'object', 'additionalProperties': {'type': 'integer'}}})
    def get(self, request):
        return Response(badges_for(request.user))
