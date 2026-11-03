from django.urls import path

from . import views as v

urlpatterns = [
    path('register/', v.RegisterView.as_view(), name='auth-register'),
    path('login/', v.LoginView.as_view(), name='auth-login'),
    path('refresh/', v.RefreshView.as_view(), name='auth-refresh'),
    path('logout/', v.LogoutView.as_view(), name='auth-logout'),
    path('logout-all/', v.LogoutAllView.as_view(), name='auth-logout-all'),
    path('session/', v.SessionView.as_view(), name='auth-session'),
    path('verify-email/', v.VerifyEmailView.as_view(), name='auth-verify-email'),
    path('verify-email/resend/', v.ResendVerificationView.as_view(), name='auth-verify-resend'),
    path('email/change/', v.ChangeEmailView.as_view(), name='auth-email-change'),
    path('email/confirm/', v.ConfirmEmailChangeView.as_view(), name='auth-email-confirm'),
    path('password/forgot/', v.ForgotPasswordView.as_view(), name='auth-password-forgot'),
    path('password/reset/', v.ResetPasswordView.as_view(), name='auth-password-reset'),
    path('password/change/', v.ChangePasswordView.as_view(), name='auth-password-change'),
    path('oauth/<str:provider>/', v.OAuthView.as_view(), name='auth-oauth'),
]
