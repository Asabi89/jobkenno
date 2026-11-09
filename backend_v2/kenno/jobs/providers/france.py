"""Fournisseurs français (clé gratuite requise) : France Travail, Adzuna (index /fr), Jooble."""
import time

from django.conf import settings
from django.core.cache import cache

from .base import NotConfigured, Provider, RawJob, parse_date, parse_salary_label

FT_CONTRACTS = {'CDI': 'cdi', 'CDD': 'cdd', 'MIS': 'temporary', 'SAI': 'seasonal', 'LIB': 'freelance',
                'FRA': 'freelance', 'CCE': 'freelance', 'DDI': 'cdd', 'DIN': 'cdi', 'TTI': 'temporary'}
FT_EXPERIENCE = {'D': 'junior', 'S': 'mid', 'E': 'mid'}


class FranceTravail(Provider):
    """API Offres d'emploi v2 (OAuth2 client_credentials). Fournit code ROME et commune INSEE : rattachement exact."""
    code, name, family, requires_key = 'france_travail', 'France Travail', 'france', True
    TOKEN_URL = 'https://entreprise.francetravail.fr/connexion/oauth2/access_token?realm=%2Fpartenaire'
    SEARCH_URL = 'https://api.francetravail.io/partenaire/offresdemploi/v2/offres/search'

    def configured(self):
        return bool(settings.FRANCE_TRAVAIL_CLIENT_ID and settings.FRANCE_TRAVAIL_CLIENT_SECRET)

    def token(self):
        cached = cache.get('provider:france_travail:token')
        if cached:
            return cached
        cid = settings.FRANCE_TRAVAIL_CLIENT_ID
        csec = settings.FRANCE_TRAVAIL_CLIENT_SECRET
        last_err = ''
        for scope in (f'application_{cid} api_offresdemploiv2 o2dsoffre', 'api_offresdemploiv2 o2dsoffre'):
            try:
                resp = self._request('POST', self.TOKEN_URL, data={
                    'grant_type': 'client_credentials', 'client_id': cid,
                    'client_secret': csec, 'scope': scope},
                    headers={'Content-Type': 'application/x-www-form-urlencoded'})
                data = resp.json()
                cache.set('provider:france_travail:token', data['access_token'],
                          max(60, data.get('expires_in', 1499) - 60))
                return data['access_token']
            except Exception as exc:
                last_err = str(exc)
        raise NotConfigured(
            f'France Travail OAuth2 a refus? les identifiants ({last_err}). '
            'V?rifiez que l?API ? Offres d?emploi v2 ? est bien souscrite sur francetravail.io.'
        )

    def fetch(self, board=None):
        if not self.configured():
            raise NotConfigured('Identifiants France Travail absents (FRANCE_TRAVAIL_CLIENT_ID / _SECRET).')
        headers = {'Authorization': f'Bearer {self.token()}'}
        days = (self.record.config or {}).get('published_since_days', 1) if self.record else 1
        # 150 offres par appel, 1 150 au maximum par requête (limite de l'API).
        for start in range(0, 1150, 150):
            resp = self._request('GET', self.SEARCH_URL, headers=headers, params={
                'range': f'{start}-{start + 149}', 'publieeDepuis': days, 'sort': 1})
            if resp.status_code == 204:
                return
            results = resp.json().get('resultats', [])
            for r in results:
                lieu = r.get('lieuTravail') or {}
                sal = (r.get('salaire') or {}).get('libelle', '')
                smin, smax, period = parse_salary_label(sal)
                yield RawJob(
                    external_id=str(r['id']), title=r.get('intitule', ''),
                    company_name=(r.get('entreprise') or {}).get('nom', '') or 'Entreprise (France Travail)',
                    company_logo=(r.get('entreprise') or {}).get('logo', ''),
                    description_html=(r.get('description') or '').replace('\n', '<br/>'),
                    apply_url=(r.get('origineOffre') or {}).get('urlOrigine', '')
                    or f"https://candidat.francetravail.fr/offres/recherche/detail/{r['id']}",
                    location_label=lieu.get('libelle', ''), insee=lieu.get('commune', ''),
                    postal_code=lieu.get('codePostal', ''), country='FR',
                    latitude=lieu.get('latitude'), longitude=lieu.get('longitude'),
                    contract_hint='alternance' if r.get('alternance') else FT_CONTRACTS.get(r.get('typeContrat'), '')
                    or r.get('typeContratLibelle', ''),
                    schedule_hint=r.get('dureeTravailLibelleConverti', ''),
                    salary_min=smin, salary_max=smax, salary_period=period, salary_label=sal,
                    experience_hint=FT_EXPERIENCE.get(r.get('experienceExige'), r.get('experienceLibelle', '')),
                    education_hint=' '.join(f.get('niveauLibelle', '') for f in r.get('formations') or []),
                    skills=[c.get('libelle') for c in r.get('competences') or [] if c.get('libelle')],
                    occupation_code=r.get('romeCode', ''),
                    published_at=parse_date(r.get('dateCreation')))
            if len(results) < 150:
                return
            time.sleep(0.2)   # quota : quelques appels par seconde


class Adzuna(Provider):
    """Index Adzuna France (agrège de nombreux sites français)."""
    code, name, family, requires_key = 'adzuna', 'Adzuna', 'france', True
    URL = 'https://api.adzuna.com/v1/api/jobs/fr/search/{page}'

    def configured(self):
        return bool(settings.ADZUNA_APP_ID and settings.ADZUNA_APP_KEY)

    def fetch(self, board=None):
        if not self.configured():
            raise NotConfigured('Identifiants Adzuna absents (ADZUNA_APP_ID / ADZUNA_APP_KEY).')
        pages = (self.record.config or {}).get('pages', 10) if self.record else 10
        for page in range(1, pages + 1):
            data = self.get_json(self.URL.format(page=page), params={
                'app_id': settings.ADZUNA_APP_ID, 'app_key': settings.ADZUNA_APP_KEY, 'results_per_page': 50,
                'max_days_old': 2, 'sort_by': 'date', 'content-type': 'application/json'})
            results = data.get('results', [])
            for r in results:
                area = (r.get('location') or {}).get('area') or []
                yield RawJob(
                    external_id=str(r['id']), title=r.get('title', ''),
                    company_name=(r.get('company') or {}).get('display_name', ''),
                    description_html=r.get('description', ''), apply_url=r.get('redirect_url', ''),
                    location_label=(r.get('location') or {}).get('display_name', ''),
                    city_name=area[-1] if len(area) >= 3 else '', country='FR',
                    latitude=r.get('latitude'), longitude=r.get('longitude'),
                    contract_hint=' '.join(x for x in (r.get('contract_type') or '', r.get('title', '')) if x),
                    schedule_hint=r.get('contract_time') or '',
                    salary_min=int(r['salary_min']) if r.get('salary_min') else None,
                    salary_max=int(r['salary_max']) if r.get('salary_max') else None,
                    salary_period='year' if r.get('salary_min') else '',
                    published_at=parse_date(r.get('created')))
            if len(results) < 50:
                return


class Jooble(Provider):
    code, name, family, requires_key = 'jooble', 'Jooble', 'france', True
    URL = 'https://jooble.org/api/{key}'

    def configured(self):
        return bool(settings.JOOBLE_API_KEY)

    def fetch(self, board=None):
        if not self.configured():
            raise NotConfigured('Clé Jooble absente (JOOBLE_API_KEY).')
        queries = (self.record.config or {}).get('queries', ['']) if self.record else ['']
        for keywords in queries:
            for page in range(1, 6):
                resp = self._request('POST', self.URL.format(key=settings.JOOBLE_API_KEY),
                                     json={'keywords': keywords, 'location': 'France', 'page': page},
                                     headers={'Content-Type': 'application/json'})
                jobs = resp.json().get('jobs', [])
                for r in jobs:
                    smin, smax, period = parse_salary_label(r.get('salary', ''))
                    yield RawJob(
                        external_id=str(r.get('id')), title=r.get('title', ''), company_name=r.get('company', ''),
                        description_html=r.get('snippet', ''), apply_url=r.get('link', ''),
                        location_label=r.get('location', ''), city_name=(r.get('location') or '').split(',')[0],
                        country='FR', contract_hint=r.get('type', ''), salary_min=smin, salary_max=smax,
                        salary_period=period, salary_label=r.get('salary', ''),
                        published_at=parse_date(r.get('updated')))
                if len(jobs) < 20:
                    break

