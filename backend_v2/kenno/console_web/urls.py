"""
Routes de la console d'administration Kenno.
"""
from django.urls import path
from . import views

urlpatterns = [
    path('', views.ConsoleHomeView.as_view(), name='console-home'),
    path('analytique/', views.AnalyticsView.as_view(), name='console-analytics'),
    path('recherche/', views.GlobalSearchView.as_view(), name='console-search'),
    path('entreprises/', views.CompaniesView.as_view(), name='console-companies'),
    path('entreprises/<uuid:pk>/', views.CompanyDetailView.as_view(), name='console-company'),
    path('entreprises/<uuid:pk>/moderer/', views.CompanyModerateView.as_view(), name='console-company-moderate'),
    path('offres/', views.JobsView.as_view(), name='console-jobs'),
    path('offres/<uuid:pk>/moderer/', views.JobModerateView.as_view(), name='console-job-moderate'),
    path('candidatures/', views.ApplicationsConsoleView.as_view(), name='console-applications'),
    path('moderation/', views.ModerationView.as_view(), name='console-moderation'),
    path('moderation/<uuid:pk>/traiter/', views.ReportHandleView.as_view(), name='console-report-handle'),
    path('moderation/conversation/<uuid:pk>/traiter/', views.ConversationReportHandleView.as_view(), name='console-conv-report-handle'),
    path('support/', views.SupportTicketsView.as_view(), name='console-support'),
    path('support/<uuid:pk>/action/', views.SupportTicketActionView.as_view(), name='console-support-action'),
    path('candidats/', views.CandidatesConsoleView.as_view(), name='console-candidates'),
    path('utilisateurs/', views.UsersView.as_view(), name='console-users'),
    path('utilisateurs/creer/', views.ConsoleUserCreateView.as_view(), name='console-user-create'),
    path('utilisateurs/<uuid:pk>/', views.ConsoleUserDetailView.as_view(), name='console-user-detail'),
    path('utilisateurs/<uuid:pk>/moderer/', views.UserModerateView.as_view(), name='console-user-moderate'),
    path('rapports/', views.ReportsView.as_view(), name='console-reports'),
    path('paiements/', views.BillingView.as_view(), name='console-billing'),
    path('sante/', views.HealthView.as_view(), name='console-health'),
    path('reglages/', views.ConsoleSettingsView.as_view(), name='console-settings'),
    path('connexion/', views.AdminLoginView.as_view(), name='console-login'),
    path('mfa/', views.AdminMFAView.as_view(), name='console-mfa'),
    path('deconnexion/', views.AdminLogoutView.as_view(), name='console-logout'),
]
