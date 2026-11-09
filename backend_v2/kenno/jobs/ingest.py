"""
Import des offres d'un fournisseur : RawJob → Job normalisé, rattaché (commune, métier ROME, compétences),
dédoublonné entre sources, indexé, puis expiration de ce qui n'est plus publié chez la source.
Chaque offre est traitée isolément : une offre défectueuse n'arrête pas la synchro (comptée « rejetée »).
"""
import hashlib
import logging
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.db.models import Case, Q, Value, When
from django.utils import timezone

from kenno.catalog.models import City, Occupation, normalize
from kenno.catalog.selectors import SkillDictionary, search_occupations

from .models import Job, JobSkill, Provider, ProviderBoard, SyncRun
from .providers import CONNECTORS, NotConfigured, ProviderError
from .providers.base import (clean_html, html_to_text, normalize_contract, normalize_experience, normalize_schedule,
                             normalize_work_mode)
from .search import refresh_search_vectors

logger = logging.getLogger('kenno.jobs.ingest')


def fingerprint(company, title, place):
    key = f'{normalize(company)}|{normalize(title)}|{normalize(place)}'
    return hashlib.sha1(key.encode()).hexdigest()


class Context:
    """Caches d'une synchro : dictionnaire de compétences, communes et métiers déjà résolus."""

    def __init__(self):
        self.skills = SkillDictionary()
        self.cities = {}
        self.occupations = {}

    def skill(self, label):
        k = normalize(label)
        return self.skills.by_key.get(k) or self.skills.alias.get(k)

    def city(self, raw):
        key = (raw.insee, raw.postal_code, raw.city_name, raw.location_label, raw.country)
        if key not in self.cities:
            self.cities[key] = resolve_city(raw)
        return self.cities[key]

    def occupation(self, raw, title):
        key = (raw.occupation_code, normalize(title))
        if key not in self.occupations:
            self.occupations[key] = resolve_occupation(raw, title)
        return self.occupations[key]


def resolve_city(raw):
    if raw.insee:
        city = City.objects.filter(insee=raw.insee).first()
        if city:
            return city
    if raw.postal_code:
        city = City.objects.filter(postal_codes__contains=[raw.postal_code]).order_by('-population').first()
        if city:
            return city
    name = raw.city_name or (raw.location_label.split(',')[0] if raw.location_label else '')
    name = name.split('(')[0].split(' - ')[-1].strip()
    if name and raw.country in ('', 'FR'):
        return City.objects.filter(key=normalize(name)).order_by('-population').first()
    return None


def resolve_occupation(raw, title):
    if raw.occupation_code:
        occ = Occupation.objects.filter(code=raw.occupation_code).first()
        if occ:
            return occ
    found = search_occupations(title, limit=1, fuzzy=False)
    return found[0][0] if found else None



def _extract_sections(html, text):
    import re
    missions, requirements, benefits = [], [], []
    blocks = re.split(r'<(?:h[2-4]|strong|b)[^>]*>(.*?)</(?:h[2-4]|strong|b)>', html or '', flags=re.I | re.S)
    bucket = 'missions'
    for idx, chunk in enumerate(blocks):
        head = re.sub(r'<[^>]+>', ' ', chunk).strip().lower()
        if idx % 2 == 1:
            if any(k in head for k in ('profil', 'qualification', 'requirement', 'who you are', 'what you bring', 'skill', 'experience', 'about you')):
                bucket = 'requirements'
            elif any(k in head for k in ('avantage', 'benefit', 'perk', 'what we offer', 'pourquoi nous', 'why join')):
                bucket = 'benefits'
            elif any(k in head for k in ('mission', 'responsibilit', 'what you', 'role', 'r?le', 'quotidien', 'task')):
                bucket = 'missions'
        else:
            items = [html_to_text(m).lstrip('?-* ').strip() for m in re.findall(r'<li[^>]*>(.*?)</li>', chunk, flags=re.I | re.S)]
            items = [it for it in items if 8 <= len(it) <= 280]
            if items:
                (requirements if bucket == 'requirements' else benefits if bucket == 'benefits' else missions).extend(items)
    if not missions and not requirements:
        sentences = [s.strip() for s in re.split(r'(?<=[.!?])\s+', text or '') if 25 <= len(s.strip()) <= 220]
        missions, requirements = sentences[:4], sentences[4:8]
    elif missions and not requirements and len(missions) >= 4:
        mid = len(missions) // 2
        missions, requirements = missions[:mid], missions[mid:]
    return missions[:6], requirements[:6], benefits[:5]


def apply_raw(job, raw, provider, board, ctx):
    """Remplit / met à jour une offre depuis la source (n'écrase jamais une décision de modération)."""
    html = clean_html(raw.description_html)[:60000]
    text = html_to_text(html)
    city = ctx.city(raw)
    company = (board.company.name if board and board.company_id else raw.company_name or '').strip()[:200]
    job.provider, job.board = provider, board
    job.company = board.company if board and board.company_id else None
    job.external_company_name = company
    job.external_company_logo = (raw.company_logo or '')[:500]
    job.title = raw.title.strip()[:200]
    job.summary = text[:300]
    job.description_html, job.description_text = html, text
    if not job.missions and not job.requirements:
        job.missions, job.requirements, job.benefits = _extract_sections(html, text)
    job.city = city
    job.location_label = (raw.location_label or (city.name if city else ''))[:200]
    job.country = 'FR' if city else (raw.country or '')[:2]
    job.latitude = raw.latitude if raw.latitude is not None else (city.latitude if city else None)
    job.longitude = raw.longitude if raw.longitude is not None else (city.longitude if city else None)
    job.contract_type = normalize_contract(raw.contract_hint, raw.title)
    job.schedule = normalize_schedule(raw.schedule_hint)
    job.work_mode = normalize_work_mode(raw.remote, raw.hybrid, raw.location_label, raw.title, text[:2000])
    job.salary_min, job.salary_max = raw.salary_min, raw.salary_max
    job.salary_period = raw.salary_period if raw.salary_min else ''
    job.salary_currency = (raw.salary_currency or 'EUR')[:3]
    job.salary_label = (raw.salary_label or '')[:200]
    job.experience_level = normalize_experience(raw.experience_hint) or normalize_experience(raw.title)
    job.apply_method, job.apply_url = Job.ApplyMethod.EXTERNAL, raw.apply_url[:1000]
    job.published_at = raw.published_at or job.published_at or timezone.now()
    job.expires_at = raw.expires_at
    job.last_seen_at = timezone.now()
    if job.status not in (Job.Status.REJECTED, Job.Status.CLOSED):
        job.status = Job.Status.PUBLISHED
    job.fingerprint = fingerprint(company, job.title, city.insee if city else job.location_label or job.country)
    if not job.occupation_id:
        job.occupation = ctx.occupation(raw, job.title)
    return job


def attach_skills(job, raw, ctx):
    labels, seen = [], set()
    for label in list(raw.skills)[:30]:
        label = str(label).strip()
        if label and normalize(label) not in seen:
            seen.add(normalize(label))
            labels.append((label, ctx.skill(label)))
    for skill in ctx.skills.find(f'{job.title}\n{job.description_text[:8000]}'):
        if skill.key not in seen and skill.kind in ('tech', 'tool', 'language'):
            seen.add(skill.key)
            labels.append((skill.name, skill))
    JobSkill.objects.filter(job=job).delete()
    JobSkill.objects.bulk_create([JobSkill(job=job, skill=skill, label=(skill.name if skill else label)[:255])
                                  for label, skill in labels[:40]], ignore_conflicts=True)


def link_duplicate(job):
    """Une même offre publiée sur plusieurs sources : la première vue reste la référence, les autres pointent vers elle."""
    if not job.fingerprint:
        return False
    original = (Job.objects.filter(fingerprint=job.fingerprint, canonical__isnull=True,
                                   status=Job.Status.PUBLISHED).exclude(pk=job.pk)
                .order_by(Case(When(company__isnull=False, then=Value(0)), default=Value(1)), 'created_at').first())
    if original is None:
        if job.canonical_id:
            job.canonical = None
            job.save(update_fields=['canonical'])
        return False
    if job.canonical_id != original.pk:
        job.canonical = original
        job.save(update_fields=['canonical'])
    return True


def sync(provider_code, board_id=None):
    provider = Provider.objects.get(code=provider_code)
    board = ProviderBoard.objects.filter(pk=board_id).first() if board_id else None
    run = SyncRun.objects.create(provider=provider, board=board)
    connector = CONNECTORS[provider.code](provider)
    seen_ids, touched = set(), []
    ctx = Context()
    try:
        if not connector.configured():
            raise NotConfigured(f'{provider.name} : clé d’accès non configurée.')
        for raw in connector.fetch(board):
            run.fetched += 1
            if not raw.external_id or not raw.title or not raw.apply_url:
                run.rejected += 1
                continue
            try:
                with transaction.atomic():
                    job = Job.objects.filter(provider=provider, external_id=raw.external_id[:200]).first()
                    created = job is None
                    job = apply_raw(job or Job(provider=provider, external_id=raw.external_id[:200]),
                                    raw, provider, board, ctx)
                    job.save()
                    attach_skills(job, raw, ctx)
                    if link_duplicate(job):
                        run.duplicates += 1
                run.created += created
                run.updated += not created
                seen_ids.add(job.pk)
                touched.append(job.pk)
            except Exception:
                run.rejected += 1
                logger.exception('Offre %s/%s ignorée', provider.code, raw.external_id)
        if run.fetched and not touched:
            raise ProviderError(f'{provider.name} : aucune offre exploitable ({run.rejected} rejetée(s)).')
        run.status = SyncRun.Status.PARTIAL if run.rejected else SyncRun.Status.SUCCESS
        provider.last_success_at, provider.last_error = timezone.now(), ''
        if board:
            board.last_success_at, board.last_error = timezone.now(), ''
    except NotConfigured as exc:
        run.status, run.error = SyncRun.Status.SKIPPED, str(exc)
        provider.last_error = str(exc)
    except ProviderError as exc:
        run.status, run.error = SyncRun.Status.ERROR, str(exc)
        provider.last_error = str(exc)
        if board:
            board.last_error = str(exc)
    except Exception as exc:
        logger.exception('Synchro %s échouée', provider.code)
        run.status, run.error = SyncRun.Status.ERROR, f'{exc.__class__.__name__}: {exc}'
        provider.last_error = run.error
    refresh_search_vectors(touched)
    if run.status in (SyncRun.Status.SUCCESS, SyncRun.Status.PARTIAL):
        run.expired = expire_stale(provider, board)
    run.finished_at = timezone.now()
    run.save()
    provider.save(update_fields=['last_success_at', 'last_error', 'updated_at'])
    if board:
        board.save(update_fields=['last_success_at', 'last_error', 'updated_at'])
    return run


def expire_stale(provider, board=None):
    """Offres de cette source qui n'y sont plus publiées depuis JOB_STALE_DAYS jours, ou dont la date est passée."""
    now = timezone.now()
    qs = Job.objects.filter(provider=provider, status=Job.Status.PUBLISHED)
    if board:
        qs = qs.filter(board=board)
    stale = qs.filter(Q(last_seen_at__lt=now - timedelta(days=settings.JOB_STALE_DAYS)) | Q(expires_at__lt=now))
    ids = list(stale.values_list('pk', flat=True))
    Job.objects.filter(pk__in=ids).update(status=Job.Status.EXPIRED)
    # Un doublon dont la référence expire devient la nouvelle référence.
    for dup in Job.objects.filter(canonical_id__in=ids, status=Job.Status.PUBLISHED):
        dup.canonical = None
        dup.save(update_fields=['canonical'])
        link_duplicate(dup)
    return len(ids)

