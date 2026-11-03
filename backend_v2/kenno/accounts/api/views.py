from django.utils import timezone
from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import serializers, status
from rest_framework.exceptions import ValidationError
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.exceptions import TokenError
from rest_framework_simplejwt.tokens import RefreshToken

from kenno.core import files
from kenno.core.api.errors import Conflict

from .. import oauth, services
from ..models import DeviceToken, EmailCode, User, UserSettings
from . import serializers as s

Detail = {200: dict}


def session_payload(request, user, **extra):
    request.user = user
    return {**services.issue_tokens(user), 'user': s.SessionUserSerializer(user, context={'request': request}).data,
            **extra}


class RegisterView(APIView):
    permission_classes = [AllowAny]
    throttle_scope = 'auth'

    @extend_schema(request=s.RegisterSerializer, responses={201: s.TokensSerializer})
    def post(self, request):
        data = s.RegisterSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        user = services.register(**data.validated_data, request=request)
        return Response(session_payload(request, user), status=status.HTTP_201_CREATED)


class LoginView(APIView):
    permission_classes = [AllowAny]
    throttle_scope = 'auth'

    @extend_schema(request=s.LoginSerializer, responses={200: s.TokensSerializer})
    def post(self, request):
        data = s.LoginSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        user = services.authenticate(**data.validated_data)
        services.cancel_deletion(user)   # se reconnecter pendant le délai annule la suppression
        user.last_login = timezone.now()
        user.save(update_fields=['last_login'])
        return Response(session_payload(request, user))


class RefreshView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []

    @extend_schema(request=s.RefreshSerializer, responses={200: dict})
    def post(self, request):
        data = s.RefreshSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        try:
            old = RefreshToken(data.validated_data['refresh'])
            user = User.objects.get(pk=old['user_id'])
        except (TokenError, User.DoesNotExist):
            return Response({'code': 'not_authenticated', 'detail': 'Session expirée. Reconnectez-vous.',
                             'fields': {}}, status=status.HTTP_401_UNAUTHORIZED)
        if user.status in (User.Status.SUSPENDED, User.Status.DELETED):
            old.blacklist()
            return Response({'code': 'not_authenticated', 'detail': 'Ce compte n’est plus accessible.',
                             'fields': {}}, status=status.HTTP_401_UNAUTHORIZED)
        old.blacklist()   # rotation : l'ancien jeton ne resservira plus
        return Response(services.issue_tokens(user))


class LogoutView(APIView):
    permission_classes = [AllowAny]

    @extend_schema(request=s.RefreshSerializer, responses={204: None})
    def post(self, request):
        data = s.RefreshSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        services.logout(data.validated_data['refresh'])
        return Response(status=status.HTTP_204_NO_CONTENT)


class LogoutAllView(APIView):
    @extend_schema(request=None, responses={204: None})
    def post(self, request):
        services.revoke_all_sessions(request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)


class SessionView(APIView):
    @extend_schema(responses={200: s.SessionUserSerializer})
    def get(self, request):
        return Response(s.SessionUserSerializer(request.user, context={'request': request}).data)


class VerifyEmailView(APIView):
    throttle_scope = 'email_code'

    @extend_schema(request=s.CodeSerializer, responses={200: s.SessionUserSerializer})
    def post(self, request):
        data = s.CodeSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        user = services.verify_email(request.user, data.validated_data['code'])
        return Response(s.SessionUserSerializer(user, context={'request': request}).data)


class ChangeEmailView(APIView):
    throttle_scope = 'email_code'

    @extend_schema(request=s.ChangeEmailSerializer, responses={200: inline_serializer('EmailChangeStarted', {
        'next': serializers.ChoiceField(choices=[('verify', 'Vérifier la nouvelle adresse'),
                                                 ('confirm', 'Confirmer avec le code reçu')]),
        'user': s.SessionUserSerializer()})})
    def post(self, request):
        data = s.ChangeEmailSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        step = services.change_email(request.user, data.validated_data['email'], data.validated_data['password'])
        return Response({'next': step,
                         'user': s.SessionUserSerializer(request.user, context={'request': request}).data})


class ConfirmEmailChangeView(APIView):
    throttle_scope = 'email_code'

    @extend_schema(request=s.CodeSerializer, responses={200: s.SessionUserSerializer})
    def post(self, request):
        data = s.CodeSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        user = services.confirm_email_change(request.user, data.validated_data['code'], request)
        return Response(s.SessionUserSerializer(user, context={'request': request}).data)


class ResendVerificationView(APIView):
    throttle_scope = 'email_code'

    @extend_schema(request=None, responses=Detail)
    def post(self, request):
        services.resend_verification(request.user)
        return Response({'detail': f'Un nouveau code a été envoyé à {request.user.email}.'})


class ForgotPasswordView(APIView):
    permission_classes = [AllowAny]
    throttle_scope = 'email_code'

    @extend_schema(request=s.EmailSerializer, responses=Detail)
    def post(self, request):
        data = s.EmailSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        services.request_password_reset(data.validated_data['email'])
        return Response({'detail': 'Si un compte existe pour cette adresse, un code vient de lui être envoyé.'})


class ResetPasswordView(APIView):
    permission_classes = [AllowAny]
    throttle_scope = 'auth'

    @extend_schema(request=s.ResetPasswordSerializer, responses={200: s.TokensSerializer})
    def post(self, request):
        data = s.ResetPasswordSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        user = services.reset_password(**data.validated_data, request=request)
        return Response(session_payload(request, user))


class ChangePasswordView(APIView):
    @extend_schema(request=s.ChangePasswordSerializer, responses={200: s.TokensSerializer})
    def post(self, request):
        data = s.ChangePasswordSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        services.change_password(request.user, data.validated_data['current_password'],
                                 data.validated_data['new_password'], request=request)
        # Les autres sessions sont fermées ; celle-ci reçoit de nouveaux jetons.
        return Response(session_payload(request, request.user))


class OAuthView(APIView):
    permission_classes = [AllowAny]
    throttle_scope = 'auth'

    @extend_schema(request=s.OAuthSerializer, responses={200: s.TokensSerializer})
    def post(self, request, provider):
        data = s.OAuthSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        v = data.validated_data
        if provider in ('google', 'apple'):
            if not v.get('id_token'):
                raise ValidationError({'id_token': ['Jeton du fournisseur manquant.']})
            identity = oauth.verify_id_token(provider, v['id_token'])
        elif provider == 'linkedin':
            if not (v.get('code') and v.get('redirect_uri')):
                raise ValidationError({'code': ['Code d’autorisation et redirect_uri requis.']})
            identity = oauth.linkedin_identity(v['code'], v['redirect_uri'], v.get('code_verifier', ''))
        else:
            raise ValidationError({'provider': ['Fournisseur inconnu.']})
        user, created = oauth.login_with(identity, role=v['role'], company_name=v['company_name'],
                                         first_name=v['first_name'], last_name=v['last_name'])
        services.cancel_deletion(user)
        return Response(session_payload(request, user, created=created),
                        status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)


# ------------------------------------------------------------------ /me : compte
class AccountView(APIView):
    @extend_schema(responses={200: s.SessionUserSerializer})
    def get(self, request):
        return Response(s.SessionUserSerializer(request.user, context={'request': request}).data)

    @extend_schema(request=s.AccountSerializer, responses={200: s.SessionUserSerializer})
    def patch(self, request):
        data = s.AccountSerializer(request.user, data=request.data, partial=True)
        data.is_valid(raise_exception=True)
        data.save()
        return Response(s.SessionUserSerializer(request.user, context={'request': request}).data)


class AvatarView(APIView):
    parser_classes = [MultiPartParser]
    throttle_scope = 'upload'

    @extend_schema(request={'multipart/form-data': {'type': 'object', 'properties': {
        'file': {'type': 'string', 'format': 'binary'}}}}, responses={200: s.SessionUserSerializer})
    def put(self, request):
        user = request.user
        stored = files.store(request.FILES.get('file'), 'avatar', owner=user)
        old = user.avatar
        user.avatar = stored
        user.save(update_fields=['avatar', 'updated_at'])
        if old:
            old.file.delete(save=False)
            old.delete()
        return Response(s.SessionUserSerializer(user, context={'request': request}).data)

    @extend_schema(responses={204: None})
    def delete(self, request):
        user = request.user
        if user.avatar:
            old, user.avatar = user.avatar, None
            user.save(update_fields=['avatar', 'updated_at'])
            old.file.delete(save=False)
            old.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class SettingsView(APIView):
    @extend_schema(responses={200: s.SettingsSerializer})
    def get(self, request):
        obj, _ = UserSettings.objects.get_or_create(user=request.user)
        return Response(s.SettingsSerializer(obj).data)

    @extend_schema(request=s.SettingsSerializer, responses={200: s.SettingsSerializer})
    def patch(self, request):
        obj, _ = UserSettings.objects.get_or_create(user=request.user)
        data = s.SettingsSerializer(obj, data=request.data, partial=True)
        data.is_valid(raise_exception=True)
        data.save()
        return Response(data.data)


class DevicesView(APIView):
    @extend_schema(request=s.DeviceSerializer, responses={204: None})
    def post(self, request):
        data = s.DeviceSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        DeviceToken.objects.update_or_create(token=data.validated_data['token'], defaults={
            'user': request.user, 'platform': data.validated_data['platform']})
        return Response(status=status.HTTP_204_NO_CONTENT)

    @extend_schema(request=s.DeviceSerializer, responses={204: None})
    def delete(self, request):
        DeviceToken.objects.filter(user=request.user, token=request.data.get('token', '')).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ExportView(APIView):
    @extend_schema(request=None, responses={202: dict})
    def post(self, request):
        services.request_export(request.user)
        return Response({'detail': f'Export en préparation : le lien de téléchargement sera envoyé à '
                                   f'{request.user.email}.'}, status=status.HTTP_202_ACCEPTED)


class DeletionCodeView(APIView):
    """Comptes sans mot de passe (Google / Apple / LinkedIn) : un code e-mail confirme la suppression."""
    throttle_scope = 'email_code'

    @extend_schema(request=None, responses=Detail)
    def post(self, request):
        if request.user.has_usable_password():
            raise Conflict('Confirmez la suppression avec votre mot de passe.')
        services.issue_code(request.user, EmailCode.Purpose.DELETE)
        return Response({'detail': f'Code envoyé à {request.user.email}.'})


class DeletionView(APIView):
    @extend_schema(request=s.DeletionSerializer, responses={202: dict})
    def post(self, request):
        data = s.DeletionSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        services.request_deletion(request.user, data.validated_data.get('password'),
                                  data.validated_data.get('code'), request=request)
        return Response({'detail': 'Votre compte est fermé et sera définitivement effacé dans 30 jours. '
                                   'Reconnectez-vous avant cette date pour annuler.'}, status=status.HTTP_202_ACCEPTED)

    @extend_schema(request=None, responses={200: s.SessionUserSerializer})
    def delete(self, request):
        """Annuler la suppression (pendant le délai)."""
        user = services.cancel_deletion(request.user)
        return Response(s.SessionUserSerializer(user, context={'request': request}).data)
