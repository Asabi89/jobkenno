from django.urls import path

from . import views as v

urlpatterns = [
    path('skills/', v.SkillsView.as_view(), name='catalog-skills'),
    path('occupations/', v.OccupationsView.as_view(), name='catalog-occupations'),
    path('occupations/<str:code>/', v.OccupationDetailView.as_view(), name='catalog-occupation'),
    path('domains/', v.DomainsView.as_view(), name='catalog-domains'),
    path('objectives/', v.ObjectivesView.as_view(), name='catalog-objectives'),
    path('cities/', v.CitiesView.as_view(), name='catalog-cities'),
    path('cities/suggestions/', v.CitySuggestionsView.as_view(), name='catalog-city-suggestions'),
    path('countries/', v.CountriesView.as_view(), name='catalog-countries'),
    path('vocabularies/', v.VocabulariesView.as_view(), name='catalog-vocabularies'),
]
