from django.contrib import admin
from django.urls import include, path
from django.views.generic import RedirectView
from drf_spectacular.views import SpectacularAPIView, SpectacularRedocView, SpectacularSwaggerView

from kenno.applications.api import urls as app_urls
from kenno.candidates.api.views import LetterTemplatesView, PublicSharedCVView
from kenno.core.api.views import FileDownloadView, HealthView
from kenno.notifications.api.views import BadgesView
from kenno.web import discovery, errors
from kenno.web.views import EntreprisesHomeView

api_v1 = [
    path('health/', HealthView.as_view(), name='health'),
    path('files/<str:token>/', FileDownloadView.as_view(), name='file-download'),
    path('auth/', include('kenno.accounts.api.urls_auth')),
    path('me/', include('kenno.accounts.api.urls_me')),
    path('me/', include('kenno.candidates.api.urls')),
    path('me/', include('kenno.jobs.api.urls_me')),
    path('me/', include('kenno.integrations.api.urls')),
    path('jobs/', include('kenno.jobs.api.urls')),
    path('notifications/', include('kenno.notifications.api.urls')),
    path('companies/', include('kenno.companies.api.urls')),
    path('applications/', include(app_urls.applications)),
    path('interviews/', include(app_urls.interviews)),
    path('offers/', include(app_urls.offers)),
    path('conversations/', include('kenno.messaging.api.urls')),
    path('support/', include('kenno.support.api.urls')),
    path('me/badges/', BadgesView.as_view(), name='me-badges'),
    path('catalog/', include('kenno.catalog.api.urls')),
    path('catalog/letter-templates/', LetterTemplatesView.as_view(), name='catalog-letter-templates'),
    path('public/cv/<str:token>/', PublicSharedCVView.as_view(), name='public-cv'),
    # Schéma généré à chaque requête depuis le code (jamais un fichier statique).
    path('schema/', SpectacularAPIView.as_view(), name='schema'),
    path('docs/', SpectacularSwaggerView.as_view(url_name='schema'), name='swagger-ui'),
    path('redoc/', SpectacularRedocView.as_view(url_name='schema'), name='redoc'),
]

urlpatterns = [
    path('maintenance/', errors.special, {'page': 'maintenance'}, name='web-maintenance'),
    path('session-expiree/', errors.special, {'page': 'session'}, name='web-session-expired'),
    path('assistance/', errors.special, {'page': 'support'}, name='web-assistance'),
    path('offres/', discovery.jobs_directory, name='public-jobs'),
    path('offres/<uuid:pk>/', discovery.job_detail, name='public-job'),
    path('employeurs/', discovery.companies_directory, name='public-companies'),
    path('employeurs/<slug:slug>/', discovery.company_detail, name='public-company'),
    path('robots.txt', discovery.robots, name='discovery-robots'),
    path('llms.txt', discovery.agents, name='discovery-agents'),
    path('sitemap.xml', discovery.sitemap, name='discovery-sitemap'),
    path('sitemap-pages.xml', discovery.sitemap_pages, name='discovery-sitemap-pages'),
    path('sitemap-offres-<int:page>.xml', discovery.sitemap_jobs, name='discovery-sitemap-jobs'),
    path('sitemap-employeurs-<int:page>.xml', discovery.sitemap_companies, name='discovery-sitemap-companies'),
    path('', RedirectView.as_view(pattern_name='entreprises-home', permanent=False)),
    path('amios/', admin.site.urls),
    path('api/v1/', include(api_v1)),
    path('recruteur/home/', EntreprisesHomeView.as_view(), name='entreprises-home'),
    path('recruteur/', include('kenno.recruit_web.urls')),
    path('console/', include('kenno.console_web.urls')),
    path('entreprises/', include('kenno.web.urls')),
]
