"""
Recherche d'offres côté candidat.

Visibilité (appliquée partout) : publiée, non expirée, visibilité publique, pas un doublon d'une autre offre,
entreprise vérifiée pour les offres directes ; pour un candidat connecté, sans ses entreprises masquées ni les
offres qu'il a signalées.
Recherche : plein texte français sans accents (titre > entreprise > description) + métiers ROME synonymes,
rayon réel en km (distance sur la sphère depuis les coordonnées de la commune), filtres structurés.
"""
from django.contrib.postgres.search import SearchQuery, SearchRank
from django.db import connection
from django.db.models import Case, F, FloatField, Q, Value, When
from django.db.models.expressions import RawSQL
from django.utils import timezone

from .models import Job

TS_CONFIG = 'french_unaccent'


def refresh_search_vectors(job_ids):
    if not job_ids:
        return
    with connection.cursor() as cur:
        cur.execute("""
            UPDATE jobs_job j SET search_vector =
                setweight(to_tsvector(%s, coalesce(j.title, '')), 'A') ||
                setweight(to_tsvector(%s, coalesce(c.name, j.external_company_name, '')), 'B') ||
                setweight(to_tsvector(%s, coalesce(o.label, '')), 'B') ||
                setweight(to_tsvector(%s, left(coalesce(j.description_text, ''), 20000)), 'C')
            FROM jobs_job j2
            LEFT JOIN companies_company c ON c.id = j2.company_id
            LEFT JOIN catalog_occupation o ON o.id = j2.occupation_id
            WHERE j.id = j2.id AND j.id = ANY(%s::uuid[])
        """, [TS_CONFIG, TS_CONFIG, TS_CONFIG, TS_CONFIG, [str(i) for i in job_ids]])


def visible_jobs(user=None):
    now = timezone.now()
    qs = (Job.objects.filter(status=Job.Status.PUBLISHED, visibility=Job.Visibility.PUBLIC, canonical__isnull=True)
          .filter(Q(expires_at__isnull=True) | Q(expires_at__gt=now))
          .filter(Q(company__isnull=True) | Q(company__status='verified'))
          .select_related('company', 'city', 'provider', 'occupation'))
    if user is not None and getattr(user, 'is_authenticated', False):
        from kenno.companies.models import CompanyRelation
        hidden = CompanyRelation.objects.filter(user=user, kind=CompanyRelation.Kind.HIDE)
        company_ids = [h.company_id for h in hidden if h.company_id]
        names = [h.external_name for h in hidden if not h.company_id]
        if company_ids:
            qs = qs.exclude(company_id__in=company_ids)
        for name in names:
            qs = qs.exclude(company__isnull=True, external_company_name__iexact=name)
        qs = qs.exclude(reports__reporter=user)
    return qs


def with_distance(qs, lat, lng):
    """Ajoute `distance_km` (formule de haversine, rayon terrestre 6 371 km)."""
    return qs.annotate(distance_km=RawSQL(
        '6371 * 2 * asin(sqrt(power(sin(radians((jobs_job.latitude - %s) / 2)), 2) + '
        'cos(radians(%s)) * cos(radians(jobs_job.latitude)) * '
        'power(sin(radians((jobs_job.longitude - %s) / 2)), 2)))', (lat, lat, lng), output_field=FloatField()))


def apply_filters(qs, params):
    """Filtres structurés : contract, work_mode (liste), salary_min, experience, occupation, city + radius_km, country,
    company, posted_within (jours), source."""
    def many(name):
        raw = params.get(name) or ''
        return [v for v in (raw.split(',') if isinstance(raw, str) else raw) if v]

    if many('contract'):
        qs = qs.filter(contract_type__in=many('contract'))
    if many('work_mode'):
        qs = qs.filter(work_mode__in=many('work_mode'))
    if params.get('salary_min'):
        try:
            floor = int(params['salary_min'])
            qs = qs.filter(Q(salary_max__gte=floor) | Q(salary_max__isnull=True, salary_min__gte=floor)) \
                .filter(salary_period__in=['year', ''])
        except ValueError:
            pass
    if many('experience'):
        qs = qs.filter(experience_level__in=many('experience'))
    if many('occupation'):
        qs = qs.filter(occupation__code__in=many('occupation'))
    if params.get('company'):
        qs = qs.filter(company__slug=params['company'])
    if many('source'):
        qs = qs.filter(provider__code__in=many('source'))
    if params.get('posted_within'):
        try:
            qs = qs.filter(published_at__gte=timezone.now() - timezone.timedelta(days=int(params['posted_within'])))
        except ValueError:
            pass
    if params.get('country'):
        qs = qs.filter(country=params['country'].upper()[:2])
    city = params.get('_city')
    if city is not None and city.latitude is not None:
        radius = float(params.get('radius_km') or 30)
        qs = with_distance(qs, city.latitude, city.longitude)
        # Une offre en télétravail complet reste proposée quelle que soit la distance (même sans lieu).
        qs = qs.filter(Q(latitude__isnull=False, distance_km__lte=radius) | Q(work_mode='remote'))
    return qs


def text_search(qs, q):
    """Plein texte français ; les métiers synonymes (ROME) élargissent la requête (« aide-soignante » → AS)."""
    from kenno.catalog.selectors import search_occupations
    q = (q or '').strip()
    if not q:
        return qs, False
    query = SearchQuery(q, config=TS_CONFIG, search_type='websearch')
    occupation_ids = [o.pk for o, _ in search_occupations(q, limit=5, fuzzy=False)]
    cond = Q(search_vector=query)
    if occupation_ids:
        cond |= Q(occupation_id__in=occupation_ids)
    occupation_bonus = Case(When(occupation_id__in=occupation_ids, then=Value(0.5)), default=Value(0.0),
                            output_field=FloatField()) if occupation_ids else Value(0.0, output_field=FloatField())
    qs = qs.filter(cond).annotate(rank=SearchRank(F('search_vector'), query) + occupation_bonus)
    return qs, True


def popular_searches(limit=8):
    """Recherches les plus fréquentes des 30 derniers jours (réelles, agrégées)."""
    from django.db.models import Count

    from kenno.matching.models import SearchHistory
    since = timezone.now() - timezone.timedelta(days=30)
    return [row['query'] for row in SearchHistory.objects.filter(created_at__gte=since).exclude(query='')
            .values('query').annotate(n=Count('id')).order_by('-n')[:limit]]


SORTS = ('relevance', 'recent', 'distance', 'salary')


def search(user, params):
    """Recherche complète : visibilité + filtres + texte, triée. `params` = paramètres de GET /jobs/ (dict).

    Renvoie (queryset, infos) ; infos = {'city': commune résolue ou None, 'sort': tri appliqué}.
    Le tri « match » est fait par le service de matching (il a besoin du profil), pas ici.
    """
    from kenno.catalog.models import City, normalize
    params = dict(params)
    city = None
    if params.get('city'):
        raw_city = str(params['city']).strip()
        city = (City.objects.filter(insee=raw_city).first()
                or City.objects.filter(key=normalize(raw_city.split('(')[0])).order_by('-population').first())
    params['_city'] = city
    qs = apply_filters(visible_jobs(user), params)
    qs, ranked = text_search(qs, params.get('q'))
    qs = qs.annotate(_is_fr=Case(
        When(country='FR', then=Value(2)),
        When(country='', then=Value(1)),
        default=Value(0),
        output_field=FloatField(),
    ))
    sort = params.get('sort') if params.get('sort') in SORTS else ('relevance' if ranked else 'recent')
    if sort == 'relevance' and ranked:
        qs = qs.order_by('-_is_fr', '-rank', '-published_at')
    elif sort == 'distance' and city is not None and city.latitude is not None:
        qs = qs.order_by(F('distance_km').asc(nulls_last=True), '-published_at')
    elif sort == 'salary':
        qs = qs.order_by('-_is_fr', F('salary_max').desc(nulls_last=True), F('salary_min').desc(nulls_last=True),
                         '-published_at')
    else:
        sort = 'recent'
        qs = qs.order_by('-top', '-_is_fr', '-published_at')
    return qs, {'city': city, 'sort': sort}
