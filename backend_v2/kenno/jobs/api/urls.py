"""Routes des offres : /api/v1/jobs/… (public + candidat) et listes personnelles sous /api/v1/me/…"""
from django.urls import path
from rest_framework.routers import SimpleRouter

from . import views as v

UUID = '<uuid:pk>'

urlpatterns = [
    path('', v.JobsView.as_view(), name='jobs'),
    path('recommended/', v.RecommendedView.as_view(), name='jobs-recommended'),
    path('latest/', v.LatestJobsView.as_view(), name='jobs-latest'),
    path('popular-searches/', v.PopularSearchesView.as_view(), name='jobs-popular-searches'),
    path('interpret/', v.InterpretView.as_view(), name='jobs-interpret'),
    path(f'{UUID}/', v.JobDetailView.as_view(), name='job-detail'),
    path(f'{UUID}/match/', v.JobMatchView.as_view(), name='job-match'),
    path(f'{UUID}/report/', v.JobReportView.as_view(), name='job-report'),
    path(f'{UUID}/dismiss/', v.JobDismissView.as_view(), name='job-dismiss'),
]

me_router = SimpleRouter(trailing_slash=True)
me_router.register('saved-jobs', v.SavedJobViewSet, basename='me-saved-job')
me_router.register('company-relations', v.CompanyRelationViewSet, basename='me-company-relation')
me_router.register('saved-searches', v.SavedSearchViewSet, basename='me-saved-search')

me_urlpatterns = [
    path('search-history/', v.SearchHistoryView.as_view(), name='me-search-history'),
    path('reports/', v.MyReportsView.as_view(), name='me-reports'),
    path(f'reports/{UUID}/', v.MyReportView.as_view(), name='me-report'),
    path(f'search-history/{UUID}/', v.SearchHistoryItemView.as_view(), name='me-search-history-item'),
] + me_router.urls
