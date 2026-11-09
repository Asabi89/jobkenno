"""Fournisseurs sans clé, Europe et télétravail. Chacun garde l'attribution et le lien vers l'offre d'origine."""
import html

from defusedxml import ElementTree

from .base import Provider, ProviderError, RawJob, guess_country, parse_date


class Arbeitnow(Provider):
    code, name, family = 'arbeitnow', 'Arbeitnow', 'remote'
    URL = 'https://www.arbeitnow.com/api/job-board-api'

    def fetch(self, board=None):
        for page in range(1, (self.record.config or {}).get('pages', 5) + 1 if self.record else 6):
            data = self.get_json(self.URL, params={'page': page})
            for r in data.get('data', []):
                loc = r.get('location', '')
                yield RawJob(external_id=r['slug'], title=r.get('title', ''), company_name=r.get('company_name', ''),
                             description_html=r.get('description', ''), apply_url=r.get('url', ''),
                             location_label=loc, country=guess_country(loc),
                             remote=bool(r.get('remote')), contract_hint=' '.join(r.get('job_types') or []),
                             skills=r.get('tags') or [], published_at=parse_date(r.get('created_at')))
            if not (data.get('links') or {}).get('next'):
                return


class Remotive(Provider):
    """Remotive demande au plus 4 appels par jour : intervalle de synchro de 6 h."""
    code, name, family = 'remotive', 'Remotive', 'remote'
    URL = 'https://remotive.com/api/remote-jobs'

    def fetch(self, board=None):
        data = self.get_json(self.URL)
        for r in data.get('jobs', []):
            yield RawJob(external_id=str(r['id']), title=r.get('title', ''), company_name=r.get('company_name', ''),
                         company_logo=r.get('company_logo') or '', description_html=r.get('description', ''),
                         apply_url=r.get('url', ''), location_label=r.get('candidate_required_location', ''),
                         country=guess_country(r.get('candidate_required_location', '')), remote=True,
                         contract_hint=r.get('job_type', ''), schedule_hint=r.get('job_type', ''),
                         salary_label=r.get('salary', ''), skills=r.get('tags') or [],
                         published_at=parse_date(r.get('publication_date')))


class RemoteOK(Provider):
    """Conditions RemoteOK : lien direct vers l'offre et mention « Remote OK » (attribution affichée)."""
    code, name, family = 'remoteok', 'Remote OK', 'remote'
    URL = 'https://remoteok.com/api'

    def fetch(self, board=None):
        data = self.get_json(self.URL)
        for r in data[1:] if isinstance(data, list) else []:   # le premier élément est la mention légale
            yield RawJob(external_id=str(r['id']), title=r.get('position', ''), company_name=r.get('company', ''),
                         company_logo=r.get('company_logo') or '', description_html=r.get('description', ''),
                         apply_url=r.get('url') or r.get('apply_url', ''), location_label=r.get('location', ''),
                         country=guess_country(r.get('location', '')), remote=True,
                         salary_min=r.get('salary_min') or None, salary_max=r.get('salary_max') or None,
                         salary_period='year' if r.get('salary_min') else '', salary_currency='USD',
                         skills=r.get('tags') or [], published_at=parse_date(r.get('date') or r.get('epoch')))


class Jobicy(Provider):
    code, name, family = 'jobicy', 'Jobicy', 'remote'
    URL = 'https://jobicy.com/api/v2/remote-jobs'

    def fetch(self, board=None):
        data = self.get_json(self.URL, params={'count': 100})
        for r in data.get('jobs', []):
            yield RawJob(external_id=str(r['id']), title=html.unescape(r.get('jobTitle', '')),
                         company_name=r.get('companyName', ''), company_logo=r.get('companyLogo') or '',
                         description_html=r.get('jobDescription', ''), apply_url=r.get('url', ''),
                         location_label=r.get('jobGeo', ''), country=guess_country(r.get('jobGeo', '')), remote=True,
                         contract_hint=' '.join(r.get('jobType') or []), experience_hint=r.get('jobLevel', ''),
                         salary_min=int(r['annualSalaryMin']) if r.get('annualSalaryMin') else None,
                         salary_max=int(r['annualSalaryMax']) if r.get('annualSalaryMax') else None,
                         salary_period='year' if r.get('annualSalaryMin') else '',
                         salary_currency=r.get('salaryCurrency') or 'USD',
                         skills=r.get('jobIndustry') or [], published_at=parse_date(r.get('pubDate')))


class Himalayas(Provider):
    code, name, family = 'himalayas', 'Himalayas', 'remote'
    URL = 'https://himalayas.app/jobs/api'

    def fetch(self, board=None):
        for offset in range(0, 400, 20):    # 20 par appel (limite de l'API)
            data = self.get_json(self.URL, params={'limit': 20, 'offset': offset})
            jobs = data.get('jobs', [])
            for r in jobs:
                where = ', '.join(r.get('locationRestrictions') or [])
                yield RawJob(external_id=r.get('guid') or r.get('applicationLink', ''), title=r.get('title', ''),
                             company_name=r.get('companyName', ''), company_logo=r.get('companyLogo') or '',
                             description_html=r.get('description', ''), apply_url=r.get('applicationLink', ''),
                             location_label=where or 'Monde', country=guess_country(where), remote=True,
                             contract_hint=r.get('employmentType', ''),
                             experience_hint=' '.join(r.get('seniority') or []),
                             salary_min=r.get('minSalary') or None, salary_max=r.get('maxSalary') or None,
                             salary_period='year' if r.get('minSalary') else '',
                             salary_currency=r.get('currency') or 'USD', skills=r.get('categories') or [],
                             published_at=parse_date(r.get('pubDate')), expires_at=parse_date(r.get('expiryDate')))
            if len(jobs) < 20:
                return


class WorkingNomads(Provider):
    code, name, family = 'workingnomads', 'Working Nomads', 'remote'
    URL = 'https://www.workingnomads.com/api/exposed_jobs/'

    def fetch(self, board=None):
        for r in self.get_json(self.URL):
            yield RawJob(external_id=r.get('url', ''), title=r.get('title', ''), company_name=r.get('company_name', ''),
                         description_html=r.get('description', ''), apply_url=r.get('url', ''),
                         location_label=r.get('location', ''), country=guess_country(r.get('location', '')),
                         remote=True, skills=[t.strip() for t in (r.get('tags') or '').split(',') if t.strip()],
                         published_at=parse_date(r.get('pub_date')))


class WeWorkRemotely(Provider):
    code, name, family = 'weworkremotely', 'We Work Remotely', 'remote'
    URL = 'https://weworkremotely.com/remote-jobs.rss'

    def fetch(self, board=None):
        try:
            root = ElementTree.fromstring(self.get_text(self.URL, headers={'Accept': 'application/rss+xml'}))
        except ElementTree.ParseError as exc:
            raise ProviderError('We Work Remotely : flux RSS illisible') from exc
        for item in root.iter('item'):
            def t(tag):
                el = item.find(tag)
                return (el.text or '').strip() if el is not None else ''
            company, _, title = t('title').partition(':')
            yield RawJob(external_id=t('guid') or t('link'), title=(title or company).strip(),
                         company_name=company.strip() if title else '', description_html=t('description'),
                         apply_url=t('link'), location_label=t('region'), country=guess_country(t('region')),
                         remote=True, contract_hint=t('type'), published_at=parse_date(t('pubDate')))


class TheMuse(Provider):
    code, name, family = 'themuse', 'The Muse', 'remote'
    URL = 'https://www.themuse.com/api/public/jobs'

    def fetch(self, board=None):
        for page in range(0, 10):
            data = self.get_json(self.URL, params={'page': page, 'location': 'Flexible / Remote'})
            for r in data.get('results', []):
                where = ', '.join(l.get('name', '') for l in r.get('locations') or [])
                yield RawJob(external_id=str(r['id']), title=r.get('name', ''),
                             company_name=(r.get('company') or {}).get('name', ''),
                             description_html=r.get('contents', ''), apply_url=(r.get('refs') or {}).get('landing_page', ''),
                             location_label=where, country=guess_country(where),
                             remote='remote' in where.lower() or 'flexible' in where.lower(),
                             experience_hint=' '.join(l.get('name', '') for l in r.get('levels') or []),
                             skills=[c.get('name') for c in r.get('categories') or []],
                             published_at=parse_date(r.get('publication_date')))
            if page + 1 >= data.get('page_count', 0):
                return
