from drf_spectacular.contrib.rest_framework_simplejwt import SimpleJWTScheme
from rest_framework.exceptions import PermissionDenied
from rest_framework_simplejwt.authentication import JWTAuthentication


class VerifiedEmailJWTAuthentication(JWTAuthentication):
    verification_routes = {
        'auth-session',
        'auth-verify-email',
        'auth-verify-resend',
        'auth-email-change',
        'auth-email-confirm',
        'auth-logout',
        'auth-logout-all',
    }

    def authenticate(self, request):
        credentials = super().authenticate(request)
        if credentials is None or credentials[0].email_verified:
            return credentials
        route = request.resolver_match
        if route and route.url_name in self.verification_routes:
            return credentials
        raise PermissionDenied(
            'Validez le code reçu par e-mail pour accéder à votre compte.',
            code='email_verification_required',
        )


class VerifiedEmailJWTScheme(SimpleJWTScheme):
    target_class = 'kenno.accounts.api.authentication.VerifiedEmailJWTAuthentication'
    priority = 1
