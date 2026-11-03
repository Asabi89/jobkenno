from rest_framework import serializers

from kenno.core import files
from kenno.core.api.serializers import StrictModelSerializer, StrictSerializer

from ..models import CHANNELS, NOTIFICATION_TYPES, User, UserSettings

SIGNUP_ROLES = [('candidate', 'Candidat'), ('recruiter', 'Recruteur')]


class SessionUserSerializer(serializers.ModelSerializer):
    """L'utilisateur connecté tel que l'app le reçoit (après connexion et sur GET /auth/session)."""
    full_name = serializers.CharField(read_only=True)
    avatar_url = serializers.SerializerMethodField()
    email_verified = serializers.BooleanField(read_only=True)
    has_password = serializers.SerializerMethodField()
    company = serializers.SerializerMethodField()
    providers = serializers.SerializerMethodField()
    onboarding_done = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ['id', 'email', 'first_name', 'last_name', 'full_name', 'phone', 'avatar_url', 'role', 'status',
                  'email_verified', 'onboarding_done', 'locale', 'has_password', 'providers', 'company',
                  'deletion_requested_at', 'created_at']
        read_only_fields = fields

    def get_avatar_url(self, user) -> str | None:
        return files.signed_url(user.avatar, self.context.get('request'), download=False)

    def get_has_password(self, user) -> bool:
        return user.has_usable_password()

    def get_providers(self, user) -> list[str]:
        return list(user.social_accounts.values_list('provider', flat=True))

    def get_onboarding_done(self, user) -> bool:
        if user.role != User.Role.CANDIDATE:
            return True
        p = getattr(user, 'candidate', None)
        return bool(p and (p.onboarding_completed_at or p.onboarding_skipped_at))

    def get_company(self, user) -> dict | None:
        from kenno.companies.services import active_membership
        m = active_membership(user)
        if m is None:
            return None
        return {'id': str(m.company.id), 'name': m.company.name, 'slug': m.company.slug,
                'status': m.company.status, 'role': m.role}


class RegisterSerializer(StrictSerializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True, trim_whitespace=False)
    first_name = serializers.CharField(max_length=80, required=False, allow_blank=True, default='')
    last_name = serializers.CharField(max_length=80, required=False, allow_blank=True, default='')
    role = serializers.ChoiceField(choices=SIGNUP_ROLES, default=User.Role.CANDIDATE)
    company_name = serializers.CharField(max_length=160, required=False, allow_blank=True, default='')
    accept_terms = serializers.BooleanField()


class LoginSerializer(StrictSerializer):
    email = serializers.EmailField()
    password = serializers.CharField(trim_whitespace=False)


class RefreshSerializer(StrictSerializer):
    refresh = serializers.CharField()


class CodeSerializer(StrictSerializer):
    code = serializers.RegexField(r'^\d{6}$', error_messages={'invalid': 'Le code contient 6 chiffres.'})


class EmailSerializer(StrictSerializer):
    email = serializers.EmailField()


class ResetPasswordSerializer(StrictSerializer):
    email = serializers.EmailField()
    code = serializers.RegexField(r'^\d{6}$', error_messages={'invalid': 'Le code contient 6 chiffres.'})
    new_password = serializers.CharField(trim_whitespace=False)


class ChangeEmailSerializer(StrictSerializer):
    email = serializers.EmailField()
    password = serializers.CharField(required=False, allow_blank=True, trim_whitespace=False, default='')


class ChangePasswordSerializer(StrictSerializer):
    current_password = serializers.CharField(required=False, allow_blank=True, trim_whitespace=False, default='')
    new_password = serializers.CharField(trim_whitespace=False)


class OAuthSerializer(StrictSerializer):
    id_token = serializers.CharField(required=False)                  # Google, Apple
    code = serializers.CharField(required=False)                      # LinkedIn
    redirect_uri = serializers.URLField(required=False)
    code_verifier = serializers.CharField(required=False, allow_blank=True)
    role = serializers.ChoiceField(choices=SIGNUP_ROLES, default=User.Role.CANDIDATE)
    company_name = serializers.CharField(max_length=160, required=False, allow_blank=True, default='')
    first_name = serializers.CharField(max_length=80, required=False, allow_blank=True, default='')   # Apple : 1re fois
    last_name = serializers.CharField(max_length=80, required=False, allow_blank=True, default='')


class AccountSerializer(StrictModelSerializer):
    """Identité modifiable par l'utilisateur (l'e-mail se change par un parcours dédié)."""

    class Meta:
        model = User
        fields = ['first_name', 'last_name', 'phone', 'locale']

    def validate_phone(self, value):
        import re
        cleaned = re.sub(r'[\s.\-()]', '', value or '')
        if cleaned and not re.fullmatch(r'\+?\d{8,15}', cleaned):
            raise serializers.ValidationError('Numéro de téléphone invalide.')
        return value.strip()


class SettingsSerializer(StrictModelSerializer):
    class Meta:
        model = UserSettings
        fields = ['notifications', 'quiet_hours_start', 'quiet_hours_end', 'theme', 'language', 'profile_visibility']

    def validate_notifications(self, value):
        if not isinstance(value, dict):
            raise serializers.ValidationError('Format attendu : {type: {canal: booléen}}.')
        current = dict(self.instance.notifications if self.instance else {})
        for type_, channels in value.items():
            if type_ not in NOTIFICATION_TYPES or not isinstance(channels, dict):
                raise serializers.ValidationError(f'Type de notification inconnu : {type_}.')
            for ch, on in channels.items():
                if ch not in CHANNELS or not isinstance(on, bool):
                    raise serializers.ValidationError(f'Canal invalide : {type_}.{ch}.')
            current[type_] = {**current.get(type_, {}), **channels}
        return current


class DeletionSerializer(StrictSerializer):
    password = serializers.CharField(required=False, allow_blank=True, trim_whitespace=False)
    code = serializers.CharField(required=False, allow_blank=True)


class DeviceSerializer(StrictSerializer):
    token = serializers.CharField(max_length=255)
    platform = serializers.ChoiceField(choices=['ios', 'android', 'web'], required=False, default='')


class TokensSerializer(serializers.Serializer):
    access = serializers.CharField()
    refresh = serializers.CharField()
    user = SessionUserSerializer()
    created = serializers.BooleanField(required=False)
