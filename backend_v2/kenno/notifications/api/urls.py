from django.urls import path

from . import views as v

urlpatterns = [
    path('', v.NotificationsView.as_view(), name='notifications'),
    path('read/', v.ReadView.as_view(), name='notifications-read'),
]
