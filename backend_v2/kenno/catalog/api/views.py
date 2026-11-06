"""Référentiels publics (lecture seule) : autocomplétions de l'onboarding, du profil, des filtres et du recruteur."""
import requests
from django.conf import settings
from django.templatetags.static import static
from django.utils.translation import override
from django_countries import countries
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import serializers, status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from .. import constants, selectors
from ..models import City, Objective, Occupation, Skill


class SkillOut(serializers.ModelSerializer):
    logo_url = serializers.SerializerMethodField()

    class Meta:
        model = Skill
        fields = ['id', 'name', 'kind', 'category', 'popular', 'logo_url']

    def get_logo_url(self, s) -> str | None:
        if not s.logo_path:
            return None
        request = self.context.get('request')
        url = static(s.logo_path)
        return request.build_absolute_uri(url) if request else url


class OccupationOut(serializers.ModelSerializer):
    domain = serializers.CharField(source='domain.label', default=None)
    domain_code = serializers.CharField(source='domain.code', default=None)

    class Meta:
        model = Occupation
        fields = ['id', 'code', 'label', 'domain', 'domain_code', 'subdomain']


class CityOut(serializers.ModelSerializer):
    class Meta:
        model = City
        fields = ['id', 'insee', 'name', 'department', 'postal_codes', 'latitude', 'longitude']


class ObjectiveOut(serializers.ModelSerializer):
    class Meta:
        model = Objective
        fields = ['code', 'label', 'description', 'contract_types']


def _limit(request, default=20, maximum=50):
    try:
        return max(1, min(int(request.query_params.get('limit', default)), maximum))
    except ValueError:
        return default


class _Public(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []


class SkillsView(_Public):
    @extend_schema(parameters=[OpenApiParameter('q', str), OpenApiParameter('kind', str, description='tech,tool,…'),
                               OpenApiParameter('limit', int)], responses={200: SkillOut(many=True)})
    def get(self, request):
        kinds = [k for k in request.query_params.get('kind', '').split(',') if k in Skill.Kind.values]
        found = selectors.search_skills(request.query_params.get('q', ''), kinds, _limit(request))
        return Response(SkillOut(found, many=True, context={'request': request}).data)


class OccupationsView(_Public):
    @extend_schema(parameters=[OpenApiParameter('q', str), OpenApiParameter('domain', str),
                               OpenApiParameter('limit', int)], responses={200: OccupationOut(many=True)})
    def get(self, request):
        found = selectors.search_occupations(request.query_params.get('q', ''),
                                             request.query_params.get('domain') or None, _limit(request))
        return Response([{**OccupationOut(o).data, 'matched_label': label} for o, label in found])


class OccupationDetailView(_Public):
    @extend_schema(responses={200: dict})
    def get(self, request, code):
        o = Occupation.objects.select_related('domain').filter(code=code).first()
        if o is None:
            from django.http import Http404
            raise Http404
        typical = o.typical_skills.select_related('skill')
        return Response({**OccupationOut(o).data, 'definition': o.definition,
                         'aliases': list(o.aliases.values_list('label', flat=True)[:50]),
                         'skills': [{'label': t.label, 'kind': t.kind, 'core': t.core,
                                     'skill_id': str(t.skill_id) if t.skill_id else None} for t in typical]})


class DomainsView(_Public):
    @extend_schema(responses={200: dict})
    def get(self, request):
        return Response([{'code': d.code, 'label': d.label, 'icon': d.icon, 'occupations_count': d.occupations_count}
                         for d in selectors.domains_with_counts()])


class ObjectivesView(_Public):
    @extend_schema(responses={200: ObjectiveOut(many=True)})
    def get(self, request):
        return Response(ObjectiveOut(Objective.objects.all(), many=True).data)


class CitiesView(_Public):
    @extend_schema(parameters=[OpenApiParameter('q', str, description='Nom ou code postal'),
                               OpenApiParameter('limit', int)], responses={200: CityOut(many=True)})
    def get(self, request):
        return Response(CityOut(selectors.search_cities(request.query_params.get('q', ''), _limit(request, 15)),
                                many=True).data)


class CountryOut(serializers.Serializer):
    code = serializers.CharField()
    label = serializers.CharField()


class CountriesView(_Public):
    @extend_schema(responses={200: CountryOut(many=True)})
    def get(self, request):
        with override('fr'):
            data = [{'code': code, 'label': str(label)} for code, label in countries]
        return Response(data)


class CitySuggestionOut(serializers.Serializer):
    place_id = serializers.CharField()
    label = serializers.CharField()
    name = serializers.CharField()


class CitySuggestionsView(APIView):
    throttle_scope = 'city_suggestions'

    @extend_schema(parameters=[OpenApiParameter('q', str, required=True),
                               OpenApiParameter('country', str, required=True)],
                   responses={200: CitySuggestionOut(many=True)})
    def get(self, request):
        query = request.query_params.get('q', '').strip()
        country = request.query_params.get('country', '').upper()
        if country not in dict(countries) or not 2 <= len(query) <= 100:
            raise serializers.ValidationError('Indiquez un pays et entre 2 et 100 caractères.')
        if not settings.GOOGLE_PLACES_API_KEY:
            return Response(status=status.HTTP_503_SERVICE_UNAVAILABLE)
        try:
            result = requests.post(
                'https://places.googleapis.com/v1/places:autocomplete',
                json={'input': query, 'includedPrimaryTypes': ['(cities)'],
                      'includedRegionCodes': [country.lower()], 'languageCode': 'fr'},
                headers={'X-Goog-Api-Key': settings.GOOGLE_PLACES_API_KEY,
                         'X-Goog-FieldMask': 'suggestions.placePrediction.placeId,suggestions.placePrediction.text,'
                                             'suggestions.placePrediction.structuredFormat.mainText'},
                timeout=(2, 4),
            )
            result.raise_for_status()
            predictions = result.json().get('suggestions', [])
        except (requests.RequestException, ValueError):
            return Response(status=status.HTTP_503_SERVICE_UNAVAILABLE)
        options = [item['placePrediction'] for item in predictions if item.get('placePrediction')]
        return Response([
            {'place_id': item['placeId'], 'label': item['text']['text'],
             'name': item.get('structuredFormat', {}).get('mainText', {}).get('text', item['text']['text'])}
            for item in options if item.get('placeId') and item.get('text', {}).get('text')
        ])


class VocabulariesView(_Public):
    """Valeurs autorisées (contrats, modes, niveaux) : l'app n'a plus de listes en dur."""

    @extend_schema(responses={200: dict})
    def get(self, request):
        def choices(enum):
            return [{'value': v, 'label': str(label)} for v, label in enum.choices]
        return Response({
            'contract_types': choices(constants.ContractType), 'work_modes': choices(constants.WorkMode),
            'experience_levels': choices(constants.ExperienceLevel),
            'education_levels': choices(constants.EducationLevel),
            'skill_levels': choices(constants.SkillLevel), 'language_levels': choices(constants.LanguageLevel),
            'skill_kinds': choices(Skill.Kind)})
