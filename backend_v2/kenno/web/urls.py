"""
URLs du site public entreprise (/entreprises/...).
"""
from django.urls import path
from django.views.generic import RedirectView

from . import views

urlpatterns = [
    path('', RedirectView.as_view(pattern_name='entreprises-home', permanent=True, query_string=True)),
    path('fonctionnalites/', views.EntreprisesFeaturesView.as_view(), name='entreprises-features'),
    path('tarifs/', views.EntreprisesPricingView.as_view(), name='entreprises-pricing'),
    path('demo/', views.EntreprisesDemoView.as_view(), name='entreprises-demo'),
    path('guides/', views.EntreprisesGuidesView.as_view(), name='entreprises-guides'),
    path('blog/', views.EntreprisesBlogHomeView.as_view(), name='entreprises-blog'),
    path('blog/articles/', views.EntreprisesBlogListView.as_view(), name='entreprises-blog-list'),
    path('blog/articles/', views.EntreprisesBlogListView.as_view(), name='entreprises-blog-articles'),
    path('aide/', views.EntreprisesHelpView.as_view(), name='entreprises-help'),
    path('contact/', views.EntreprisesContactView.as_view(), name='entreprises-contact'),
]
