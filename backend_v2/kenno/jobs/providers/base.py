"""
Socle des connecteurs d'offres. Chaque fournisseur produit des `RawJob` (format commun) ; la normalisation
(HTML assaini, contrat, mode, salaire, commune, métier ROME) et l'enregistrement sont communs (ingest.py).

Un connecteur ne fabrique jamais d'offre : en cas d'erreur il lève `ProviderError` et la synchro est notée en échec.
"""
import re
import unicodedata
from dataclasses import dataclass, field
from datetime import datetime, timezone as dt_timezone

import nh3
from django.utils.dateparse import parse_datetime

from kenno.core.resilience import breaker, http_request

USER_AGENT = 'KennoJobBoard/2.0 (+https://kenno.fr; contact@kenno.fr)'


class ProviderError(Exception):
    pass


class NotConfigured(ProviderError):
    pass


@dataclass
class RawJob:
    external_id: str
    title: str
    company_name: str = ''
    company_logo: str = ''
    description_html: str = ''
    apply_url: str = ''
    location_label: str = ''
    city_name: str = ''
    postal_code: str = ''
    insee: str = ''
    country: str = ''                 # ISO-2 ; vide = inconnu
    latitude: float | None = None
    longitude: float | None = None
    remote: bool | None = None
    hybrid: bool | None = None
    contract_hint: str = ''           # texte brut du contrat, interprété par normalize_contract
    schedule_hint: str = ''
    salary_min: int | None = None
    salary_max: int | None = None
    salary_period: str = ''
    salary_currency: str = 'EUR'
    salary_label: str = ''
    experience_hint: str = ''
    education_hint: str = ''
    skills: list = field(default_factory=list)
    occupation_code: str = ''         # code ROME si la source le fournit
    published_at: datetime | None = None
    expires_at: datetime | None = None


class Provider:
    code = ''
    name = ''
    family = ''
    requires_key = False
    uses_boards = False

    def __init__(self, record=None):
        self.record = record
        self.breaker = breaker(f'provider:{self.code}', label=self.name)

    def configured(self):
        return True

    def fetch(self, board=None):
        """Itère sur les RawJob de la source (ou d'une page carrière si `uses_boards`)."""
        raise NotImplementedError

    # -------------------------------------------------------------- utilitaires HTTP
    def get_json(self, url, **kwargs):
        resp = self._request('GET', url, **kwargs)
        try:
            return resp.json()
        except ValueError as exc:
            raise ProviderError(f'{self.name} : réponse illisible') from exc

    def get_text(self, url, **kwargs):
        return self._request('GET', url, **kwargs).text

    def _request(self, method, url, **kwargs):
        from kenno.core.api.errors import Unavailable
        headers = {'User-Agent': USER_AGENT, 'Accept': 'application/json', **kwargs.pop('headers', {})}
        try:
            resp = http_request(method, url, breaker=self.breaker, headers=headers, timeout=(8, 40), **kwargs)
        except Unavailable as exc:
            raise ProviderError(f'{self.name} injoignable : {exc.detail}') from exc
        if resp.status_code in (401, 403):
            raise NotConfigured(f'{self.name} refuse l’accès (HTTP {resp.status_code}) : vérifiez la clé.')
        if resp.status_code == 404:
            raise ProviderError(f'{self.name} : ressource introuvable (HTTP 404).')
        if resp.status_code == 429:
            raise ProviderError(f'{self.name} : quota atteint (HTTP 429).')
        if resp.status_code >= 400:
            raise ProviderError(f'{self.name} : HTTP {resp.status_code}.')
        return resp


# ------------------------------------------------------------------ normalisation commune
ALLOWED_TAGS = {'p', 'br', 'ul', 'ol', 'li', 'strong', 'b', 'em', 'i', 'h2', 'h3', 'h4', 'a', 'blockquote'}


def clean_html(raw):
    if not raw:
        return ''
    html = raw
    if '&lt;' in html and '<' not in html:      # HTML échappé (Greenhouse)
        import html as h
        html = h.unescape(html)
    return nh3.clean(html, tags=ALLOWED_TAGS, attributes={'a': {'href'}}, link_rel='noopener nofollow',
                     url_schemes={'http', 'https', 'mailto'}).strip()


def html_to_text(html):
    import html as h
    text = re.sub(r'<(br|/p|/li|/h\d)\s*/?>', '\n', html or '', flags=re.I)
    text = re.sub(r'<li[^>]*>', '• ', text, flags=re.I)
    text = re.sub(r'<[^>]+>', '', text)
    text = h.unescape(text)
    return re.sub(r'\n{3,}', '\n\n', re.sub(r'[ \t]+', ' ', text)).strip()


def plain(text):
    return unicodedata.normalize('NFKD', str(text or '')).encode('ascii', 'ignore').decode().lower()


CONTRACT_RULES = [
    (r'alternan|apprenti|professionnalisation|work[- ]?study', 'apprenticeship'),
    (r'\bstage\b|stagiaire|intern(ship)?\b', 'internship'),
    (r'\bcdi\b|permanent|indetermin|full[- ]?time permanent', 'cdi'),
    (r'\bcdd\b|fixed[- ]?term|determin', 'cdd'),
    (r'interim|\bmis\b|temporary|temp\b', 'temporary'),
    (r'saisonn|seasonal|\bsai\b', 'seasonal'),
    (r'freelance|independ|contractor|\bcontract\b|\blib\b|portage', 'freelance'),
    (r'job etudiant|student job', 'student_job'),
]


def normalize_contract(*hints):
    text = plain(' '.join(h for h in hints if h))
    for pattern, value in CONTRACT_RULES:
        if re.search(pattern, text):
            return value
    return ''


def normalize_schedule(hint):
    text = plain(hint)
    if re.search(r'partiel|part[- ]?time', text):
        return 'part_time'
    if re.search(r'plein|full[- ]?time', text):
        return 'full_time'
    return ''


def normalize_work_mode(remote, hybrid, *hints):
    text = plain(' '.join(h for h in hints if h))
    if hybrid or re.search(r'hybrid|hybride|teletravail partiel|partial remote|\d jours? de teletravail', text):
        return 'hybrid'
    if remote or re.search(r'full[- ]?remote|100 ?% (remote|teletravail)|teletravail (total|complet)|\bremote\b',
                           text):
        return 'remote'
    if remote is False:
        return 'onsite'
    return ''


EXPERIENCE_RULES = [(r'stagi|intern|etudiant|student|sans experience|debutant accepte|^d$', 'student'),
                    (r'junior|debutant|entry|0 ?- ?2|1 an', 'junior'),
                    (r'senior|confirme 6|6 ans|7 ans|8 ans|10 ans', 'senior'),
                    (r'lead|principal|staff|expert|head of|director|directeur', 'expert'),
                    (r'confirme|mid|intermediate|3 ans|4 ans|5 ans|experience exigee|^e$', 'mid')]


def normalize_experience(hint):
    text = plain(hint)
    for pattern, value in EXPERIENCE_RULES:
        if re.search(pattern, text):
            return value
    return ''


def parse_salary_label(label):
    """« Annuel de 42000 à 48000 Euros » / « 35k-45k € » / « 12,50 € de l'heure » → (min, max, période)."""
    if not label:
        return None, None, ''
    text = plain(label).replace(' ', '').replace(' ', '')
    period = 'hour' if re.search(r'heure|horaire|hour|/h\b', text) else 'month' if re.search(r'mens|mois|month',
                                                                                             text) else 'year'
    numbers = []
    for raw, k in re.findall(r'(\d+(?:[.,]\d+)?)(k?)', text):
        value = float(raw.replace(',', '.')) * (1000 if k else 1)
        if value >= 5:
            numbers.append(int(value))
    if not numbers:
        return None, None, ''
    return min(numbers), max(numbers) if len(numbers) > 1 else None, period


def parse_date(value):
    if value in (None, ''):
        return None
    if isinstance(value, (int, float)):
        seconds = value / 1000 if value > 10_000_000_000 else value
        return datetime.fromtimestamp(seconds, tz=dt_timezone.utc)
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=dt_timezone.utc)
    text = str(value).strip()
    parsed = parse_datetime(text.replace('Z', '+00:00')) if 'T' in text or ' ' in text else None
    if parsed is None:
        from email.utils import parsedate_to_datetime
        try:
            parsed = parsedate_to_datetime(text)
        except (TypeError, ValueError):
            try:
                parsed = datetime.fromisoformat(text[:10])
            except ValueError:
                return None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=dt_timezone.utc)


COUNTRY_NAMES = {'france': 'FR', 'germany': 'DE', 'deutschland': 'DE', 'allemagne': 'DE', 'spain': 'ES',
                 'espagne': 'ES', 'united kingdom': 'GB', 'uk': 'GB', 'royaume-uni': 'GB', 'belgium': 'BE',
                 'belgique': 'BE', 'netherlands': 'NL', 'pays-bas': 'NL', 'switzerland': 'CH', 'suisse': 'CH',
                 'italy': 'IT', 'italie': 'IT', 'portugal': 'PT', 'ireland': 'IE', 'usa': 'US',
                 'united states': 'US', 'canada': 'CA', 'luxembourg': 'LU', 'austria': 'AT', 'poland': 'PL'}


def guess_country(*hints):
    text = plain(' '.join(h for h in hints if h))
    for name, code in COUNTRY_NAMES.items():
        if re.search(rf'\b{re.escape(name)}\b', text):
            return code
    return ''
