"""Aide et légal (/api/v1/support/) : FAQ, documents légaux, contact."""
from django.db.models import Q
from django.http import Http404
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers, status
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from kenno.core.api.serializers import StrictSerializer

from .. import services
from ..models import FaqArticle, LegalDocument, SupportTicket


class FaqOut(serializers.ModelSerializer):
    class Meta:
        model = FaqArticle
        fields = ['id', 'question', 'answer', 'topic', 'audience']


class LegalOut(serializers.ModelSerializer):
    accepted = serializers.SerializerMethodField()

    class Meta:
        model = LegalDocument
        fields = ['slug', 'version', 'title', 'sections', 'published_at', 'requires_acceptance', 'accepted']

    def get_accepted(self, doc) -> bool | None:
        user = self.context['request'].user
        if not user.is_authenticated:
            return None
        return user.legal_acceptances.filter(document=doc.slug, version=doc.version).exists()


class TicketIn(StrictSerializer):
    name = serializers.CharField(max_length=160)
    email = serializers.EmailField()
    topic = serializers.ChoiceField(choices=SupportTicket.Topic.choices)
    subject = serializers.CharField(max_length=200, required=False, allow_blank=True)
    message = serializers.CharField(min_length=10, max_length=5000)


class TicketOut(serializers.ModelSerializer):
    messages = serializers.SerializerMethodField()

    class Meta:
        model = SupportTicket
        fields = ['id', 'reference', 'topic', 'subject', 'status', 'created_at', 'resolved_at', 'messages']

    def get_messages(self, t) -> list[dict]:
        return [{'from_staff': m.from_staff, 'body': m.body, 'created_at': m.created_at} for m in t.messages.all()]


class FaqView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(parameters=[OpenApiParameter('q', str), OpenApiParameter('audience', str,
                                                                             enum=['candidate', 'recruiter'])],
                   responses={200: FaqOut(many=True)})
    def get(self, request):
        qs = FaqArticle.objects.filter(published=True)
        audience = request.query_params.get('audience')
        if audience in ('candidate', 'recruiter'):
            qs = qs.filter(audience__in=['all', audience])
        q = request.query_params.get('q', '').strip()
        if q:
            qs = qs.filter(Q(question__unaccent__icontains=q) | Q(answer__unaccent__icontains=q))
        return Response(FaqOut(qs, many=True).data)


class LegalView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(responses={200: LegalOut})
    def get(self, request, slug):
        doc = services.current_document(slug)
        if doc is None:
            raise Http404
        return Response(LegalOut(doc, context={'request': request}).data)


class LegalAcceptView(APIView):
    """Acceptation tracée d'une nouvelle version (quand `requires_acceptance`)."""
    permission_classes = [IsAuthenticated]

    @extend_schema(request=None, responses={204: None})
    def post(self, request, slug):
        from kenno.accounts.models import LegalAcceptance
        from kenno.core.audit import client_ip
        doc = services.current_document(slug)
        if doc is None:
            raise Http404
        LegalAcceptance.objects.get_or_create(user=request.user, document=doc.slug, version=doc.version,
                                              defaults={'ip_address': client_ip(request)})
        return Response(status=status.HTTP_204_NO_CONTENT)


class ContactView(APIView):
    """Canaux de contact support réellement ouverts (le client masque ceux qui sont vides)."""
    permission_classes = [AllowAny]

    @extend_schema(responses={200: dict})
    def get(self, request):
        from django.conf import settings
        return Response({
            'email': settings.SUPPORT_EMAIL or None,
            'phone': settings.SUPPORT_PHONE or None,
            'hours': settings.SUPPORT_HOURS or None,
            'chat': False,  # pas de chat en direct tant qu'un backend temps réel n'est pas branché
        })


class TicketsView(APIView):
    throttle_scope = 'contact'

    def get_permissions(self):
        return [IsAuthenticated()] if self.request.method == 'GET' else [AllowAny()]

    def get_throttles(self):
        return [ScopedRateThrottle()] if self.request.method == 'POST' else []

    @extend_schema(responses={200: TicketOut(many=True)})
    def get(self, request):
        qs = SupportTicket.objects.filter(user=request.user).prefetch_related('messages')
        return Response(TicketOut(qs, many=True).data)

    @extend_schema(request=TicketIn, responses={201: TicketOut})
    def post(self, request):
        data = TicketIn(data=request.data)
        data.is_valid(raise_exception=True)
        user = request.user if request.user.is_authenticated else None
        ticket = services.open_ticket(user=user, **data.validated_data)
        return Response(TicketOut(ticket).data, status=status.HTTP_201_CREATED)
