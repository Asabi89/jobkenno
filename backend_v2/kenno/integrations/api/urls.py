from django.urls import path

from . import views as v

PROVIDER = '<str:provider>'

urlpatterns = [
    path('connected-accounts/', v.ToolsView.as_view(), name='me-tools'),
    path(f'connected-accounts/{PROVIDER}/', v.ToolView.as_view(), name='me-tool'),
    path(f'connected-accounts/{PROVIDER}/sync/', v.ToolSyncView.as_view(), name='me-tool-sync'),
]
