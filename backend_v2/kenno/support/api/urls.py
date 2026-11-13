from django.urls import path

from . import views as v

urlpatterns = [
    path('faq/', v.FaqView.as_view(), name='support-faq'),
    path('contact/', v.ContactView.as_view(), name='support-contact'),
    path('legal/<slug:slug>/', v.LegalView.as_view(), name='support-legal'),
    path('legal/<slug:slug>/accept/', v.LegalAcceptView.as_view(), name='support-legal-accept'),
    path('tickets/', v.TicketsView.as_view(), name='support-tickets'),
]
