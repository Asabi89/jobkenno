"""Outils connectés (/api/v1/me/connected-accounts/)."""
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView

from kenno.candidates.api.views import IsCandidate
from kenno.core.api.serializers import StrictSerializer
from kenno.core.queue import enqueue

from .. import providers, services
from ..models import ConnectedAccount

PROVIDER_INFO = {
    'gmail': 'Repère les réponses des entreprises et ajoute vos entretiens à Google Agenda.',
    'outlook': 'Repère les réponses des entreprises et ajoute vos entretiens à votre agenda Outlook.',
    'linkedin': 'Complète votre nom et votre photo de profil.',
}


class ToolOut(serializers.Serializer):
    provider = serializers.ChoiceField(choices=ConnectedAccount.Provider.choices)
    label = serializers.CharField()
    description = serializers.CharField()
    available = serializers.BooleanField(help_text='Configuré sur le serveur (identifiants OAuth présents).')
    scopes = serializers.ListField(child=serializers.CharField(), help_text='À demander lors de l’autorisation.')
    connected = serializers.BooleanField()
    email = serializers.CharField(allow_blank=True)
    status = serializers.CharField(allow_blank=True)
    last_error = serializers.CharField(allow_blank=True)
    last_sync_at = serializers.DateTimeField(allow_null=True)
    sync_mail = serializers.BooleanField()
    sync_calendar = serializers.BooleanField()


class ConnectIn(StrictSerializer):
    code = serializers.CharField(max_length=2000)
    redirect_uri = serializers.URLField(max_length=500)
    code_verifier = serializers.CharField(max_length=200, required=False, allow_blank=True)


class OptionsIn(StrictSerializer):
    sync_mail = serializers.BooleanField(required=False)
    sync_calendar = serializers.BooleanField(required=False)


def tool_rows(user):
    accounts = {a.provider: a for a in ConnectedAccount.objects.filter(user=user)}
    rows = []
    for provider, label in ConnectedAccount.Provider.choices:
        a = accounts.get(provider)
        rows.append({'provider': provider, 'label': label, 'description': PROVIDER_INFO[provider],
                     'available': providers.configured(provider), 'scopes': providers.CONFIG[provider]['scopes'],
                     'connected': a is not None, 'email': a.email if a else '', 'status': a.status if a else '',
                     'last_error': a.last_error if a else '', 'last_sync_at': a.last_sync_at if a else None,
                     'sync_mail': a.sync_mail if a else False, 'sync_calendar': a.sync_calendar if a else False})
    return rows


class ToolsView(APIView):
    permission_classes = [IsCandidate]

    @extend_schema(responses={200: ToolOut(many=True)})
    def get(self, request):
        return Response(ToolOut(tool_rows(request.user), many=True).data)


class ToolView(APIView):
    permission_classes = [IsCandidate]

    def _row(self, request, provider):
        return Response(ToolOut(next(r for r in tool_rows(request.user) if r['provider'] == provider)).data)

    @extend_schema(request=ConnectIn, responses={201: ToolOut})
    def post(self, request, provider):
        """Fin de l'autorisation : le code obtenu par l'app est échangé par le serveur."""
        data = ConnectIn(data=request.data)
        data.is_valid(raise_exception=True)
        services.connect(request.user, provider, **data.validated_data)
        response = self._row(request, provider)
        response.status_code = status.HTTP_201_CREATED
        return response

    @extend_schema(request=OptionsIn, responses={200: ToolOut})
    def patch(self, request, provider):
        account = get_object_or_404(ConnectedAccount, user=request.user, provider=provider)
        data = OptionsIn(data=request.data)
        data.is_valid(raise_exception=True)
        for key, value in data.validated_data.items():
            setattr(account, key, value)
        account.save()
        return self._row(request, provider)

    @extend_schema(responses={204: None})
    def delete(self, request, provider):
        services.disconnect(get_object_or_404(ConnectedAccount, user=request.user, provider=provider))
        return Response(status=status.HTTP_204_NO_CONTENT)


class ToolSyncView(APIView):
    permission_classes = [IsCandidate]

    @extend_schema(request=None, responses={202: None})
    def post(self, request, provider):
        account = get_object_or_404(ConnectedAccount, user=request.user, provider=provider)
        enqueue('kenno.integrations.tasks.sync_account', queue='sync', account_id=str(account.pk))
        return Response({'detail': 'Synchronisation lancée.'}, status=status.HTTP_202_ACCEPTED)
