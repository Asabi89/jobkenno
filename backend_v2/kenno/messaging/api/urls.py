from django.urls import path

from . import views as v

urlpatterns = [
    path('', v.ConversationsView.as_view(), name='conversations'),
    path('<uuid:pk>/', v.ConversationView.as_view(), name='conversation'),
    path('<uuid:pk>/messages/', v.MessagesView.as_view(), name='conversation-messages'),
    path('<uuid:pk>/read/', v.ReadView.as_view(), name='conversation-read'),
    path('<uuid:pk>/report/', v.ReportView.as_view(), name='conversation-report'),
]
