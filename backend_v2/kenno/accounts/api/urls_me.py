from django.urls import path

from . import views as v

urlpatterns = [
    path('account/', v.AccountView.as_view(), name='me-account'),
    path('account/avatar/', v.AvatarView.as_view(), name='me-avatar'),
    path('account/deletion/', v.DeletionView.as_view(), name='me-deletion'),
    path('account/deletion/code/', v.DeletionCodeView.as_view(), name='me-deletion-code'),
    path('account/export/', v.ExportView.as_view(), name='me-export'),
    path('settings/', v.SettingsView.as_view(), name='me-settings'),
    path('devices/', v.DevicesView.as_view(), name='me-devices'),
]
