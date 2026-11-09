"""
Pages carrière publiques d'entreprises (ATS), sans clé : l'admin choisit les entreprises suivies (ProviderBoard).
Offres de première main, avec lien de candidature direct chez l'entreprise.
"""
from defusedxml import ElementTree

from .base import Provider, ProviderError, RawJob, guess_country, parse_date


class _ATS(Provider):
    family = 'ats'
    uses_boards = True

    def fetch(self, board=None):
        if board is None:
            raise ProviderError(f'{self.name} : aucune page carrière indiquée.')
        yield from self.fetch_board(board.board, board.company_name)


class Greenhouse(_ATS):
    code, name = 'greenhouse', 'Greenhouse'

    def fetch_board(self, slug, company):
        data = self.get_json(f'https://boards-api.greenhouse.io/v1/boards/{slug}/jobs', params={'content': 'true'})
        for r in data.get('jobs', []):
            loc = (r.get('location') or {}).get('name', '')
            yield RawJob(external_id=str(r['id']), title=r.get('title', ''), company_name=company,
                         description_html=r.get('content', ''), apply_url=r.get('absolute_url', ''),
                         location_label=loc, city_name=loc.split(',')[0], country=guess_country(loc),
                         remote='remote' in loc.lower() or None, published_at=parse_date(r.get('updated_at')))


class Lever(_ATS):
    code, name = 'lever', 'Lever'

    def fetch_board(self, slug, company):
        for r in self.get_json(f'https://api.lever.co/v0/postings/{slug}', params={'mode': 'json'}):
            cat = r.get('categories') or {}
            lists = ''.join(f"<h3>{l.get('text', '')}</h3><ul>{l.get('content', '')}</ul>" for l in r.get('lists') or [])
            yield RawJob(external_id=r['id'], title=r.get('text', ''), company_name=company,
                         description_html=(r.get('description') or '') + lists + (r.get('additional') or ''),
                         apply_url=r.get('applyUrl') or r.get('hostedUrl', ''), location_label=cat.get('location', ''),
                         city_name=(cat.get('location') or '').split(',')[0],
                         country=(r.get('country') or guess_country(cat.get('location', ''))),
                         remote=r.get('workplaceType') == 'remote', hybrid=r.get('workplaceType') == 'hybrid',
                         contract_hint=cat.get('commitment', ''), schedule_hint=cat.get('commitment', ''),
                         published_at=parse_date(r.get('createdAt')))


class Ashby(_ATS):
    code, name = 'ashby', 'Ashby'

    def fetch_board(self, slug, company):
        data = self.get_json(f'https://api.ashbyhq.com/posting-api/job-board/{slug}',
                             params={'includeCompensation': 'true'})
        for r in data.get('jobs', []):
            if not r.get('isListed', True):
                continue
            addr = ((r.get('address') or {}).get('postalAddress') or {})
            comp = (r.get('compensation') or {}).get('summaryComponents') or []
            salary = next((c for c in comp if c.get('compensationType') == 'Salary'), {})
            yield RawJob(external_id=r['id'], title=r.get('title', ''), company_name=company,
                         description_html=r.get('descriptionHtml', ''), apply_url=r.get('applyUrl') or r.get('jobUrl', ''),
                         location_label=r.get('location', ''), city_name=addr.get('addressLocality', ''),
                         country=guess_country(addr.get('addressCountry', ''), r.get('location', '')),
                         remote=bool(r.get('isRemote')), hybrid=r.get('workplaceType') == 'Hybrid',
                         contract_hint=r.get('employmentType', ''), schedule_hint=r.get('employmentType', ''),
                         salary_min=int(salary['minValue']) if salary.get('minValue') else None,
                         salary_max=int(salary['maxValue']) if salary.get('maxValue') else None,
                         salary_period='year' if salary.get('interval', '').startswith('1 YEAR') else '',
                         salary_currency=salary.get('currencyCode') or 'EUR',
                         published_at=parse_date(r.get('publishedAt')))


class SmartRecruiters(_ATS):
    code, name = 'smartrecruiters', 'SmartRecruiters'

    def fetch_board(self, slug, company):
        base = f'https://api.smartrecruiters.com/v1/companies/{slug}/postings'
        for offset in range(0, 1000, 100):
            page = self.get_json(base, params={'limit': 100, 'offset': offset})
            for p in page.get('content', []):
                detail = self.get_json(f"{base}/{p['id']}")
                sections = (detail.get('jobAd') or {}).get('sections') or {}
                body = ''.join(f"<h3>{s.get('title', '')}</h3>{s.get('text', '')}" for s in sections.values()
                               if isinstance(s, dict) and s.get('text'))
                loc = p.get('location') or {}
                yield RawJob(external_id=p['id'], title=p.get('name', ''), company_name=company,
                             description_html=body, apply_url=detail.get('applyUrl') or detail.get('postingUrl', ''),
                             location_label=', '.join(x for x in (loc.get('city'), loc.get('country')) if x),
                             city_name=loc.get('city', ''), country=(loc.get('country') or '').upper()[:2],
                             remote=bool(loc.get('remote')),
                             contract_hint=(p.get('typeOfEmployment') or {}).get('label', ''),
                             experience_hint=(p.get('experienceLevel') or {}).get('label', ''),
                             published_at=parse_date(p.get('releasedDate')))
            if offset + 100 >= page.get('totalFound', 0):
                return


class Workable(_ATS):
    code, name = 'workable', 'Workable'

    def fetch_board(self, slug, company):
        data = self.get_json(f'https://apply.workable.com/api/v1/widget/accounts/{slug}', params={'details': 'true'})
        for r in data.get('jobs', []):
            yield RawJob(external_id=r.get('shortcode') or r.get('code', ''), title=r.get('title', ''),
                         company_name=company or data.get('name', ''), description_html=r.get('description', ''),
                         apply_url=r.get('application_url') or r.get('url', ''),
                         location_label=', '.join(x for x in (r.get('city'), r.get('country')) if x),
                         city_name=r.get('city', ''), country=guess_country(r.get('country', '')),
                         remote=bool(r.get('telecommuting')), contract_hint=r.get('employment_type', ''),
                         schedule_hint=r.get('employment_type', ''),
                         published_at=parse_date(r.get('published_on') or r.get('created_at')))


class Recruitee(_ATS):
    code, name = 'recruitee', 'Recruitee'

    def fetch_board(self, slug, company):
        data = self.get_json(f'https://{slug}.recruitee.com/api/offers/')
        for r in data.get('offers', []):
            sal = r.get('salary') or {}
            yield RawJob(external_id=str(r['id']), title=r.get('title', ''),
                         company_name=company or r.get('company_name', ''),
                         description_html=(r.get('description') or '') + (r.get('requirements') or ''),
                         apply_url=r.get('careers_apply_url') or r.get('careers_url', ''),
                         location_label=r.get('location', ''), city_name=r.get('city', ''),
                         country=(r.get('country_code') or '').upper(), remote=bool(r.get('remote')),
                         hybrid=bool(r.get('hybrid')), contract_hint=r.get('employment_type_code', ''),
                         schedule_hint=r.get('employment_type_code', ''),
                         salary_min=int(float(sal['min'])) if sal.get('min') else None,
                         salary_max=int(float(sal['max'])) if sal.get('max') else None,
                         salary_period={'year': 'year', 'month': 'month', 'hour': 'hour'}.get(sal.get('period'), ''),
                         salary_currency=sal.get('currency') or 'EUR', published_at=parse_date(r.get('published_at')))


class Teamtailor(_ATS):
    """Flux RSS public de la page carrière (`https://<entreprise>.teamtailor.com/jobs.rss`)."""
    code, name = 'teamtailor', 'Teamtailor'
    NS = {'tt': 'https://teamtailor.com/locations'}

    def fetch_board(self, slug, company):
        url = slug if slug.startswith('http') else f'https://{slug}.teamtailor.com/jobs.rss'
        try:
            root = ElementTree.fromstring(self.get_text(url, headers={'Accept': 'application/rss+xml'}))
        except ElementTree.ParseError as exc:
            raise ProviderError('Teamtailor : flux RSS illisible') from exc
        for item in root.iter('item'):
            def t(tag):
                el = item.find(tag, self.NS)
                return (el.text or '').strip() if el is not None else ''
            city = t('tt:locations/tt:location/tt:city')
            country = t('tt:locations/tt:location/tt:country')
            yield RawJob(external_id=t('guid') or t('link'), title=t('title'), company_name=company,
                         description_html=t('description'), apply_url=t('link'),
                         location_label=', '.join(x for x in (city, country) if x), city_name=city,
                         country=guess_country(country), remote=t('remoteStatus') == 'fully' or None,
                         hybrid=t('remoteStatus') == 'hybrid' or None, published_at=parse_date(t('pubDate')))
