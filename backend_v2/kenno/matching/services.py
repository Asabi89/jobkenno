"""
Recommandations et alertes, construites sur le moteur explicable (`engine`).

Recommandations : présélection en base (métiers / domaines visés, compétences, mots du titre, télétravail), puis
score détaillé des offres présélectionnées. Les offres « pas intéressé » et celles où le candidat a déjà postulé
sont exclues. Le résultat est mis en cache quelques minutes, avec une clé qui change dès que le profil change.
Sans profil exploitable, la réponse le dit (`profile_ready = False`) au lieu d'inventer des recommandations.
"""
import hashlib
import json
import logging

from django.core.cache import cache
from django.db.models import Prefetch, Q
from django.utils import timezone

from kenno.jobs.models import Job, JobSkill
from kenno.jobs.search import search, visible_jobs

from . import engine
from .models import MatchSignal, SavedSearch

logger = logging.getLogger('kenno.matching')

POOL_SIZE = 500          # offres scorées au plus par calcul
CACHE_SECONDS = 600
MATCH_SORT_POOL = 300    # tri « meilleur match » d'une recherche : sur les N plus pertinentes


def _signature(ctx):
    raw = json.dumps({k: sorted(v) if isinstance(v, set) else v for k, v in ctx.__dict__.items()
                      if k != 'skill_names'}, sort_keys=True, default=str)
    return hashlib.sha1(raw.encode()).hexdigest()[:16]


def profile_ready(ctx):
    return bool(ctx.occupation_ids or ctx.domain_ids or ctx.skill_ids or ctx.title_tokens)


def excluded_job_ids(user):
    return set(MatchSignal.objects.filter(user=user, kind__in=[MatchSignal.Kind.DISMISS, MatchSignal.Kind.APPLY])
               .values_list('job_id', flat=True))


def with_skills(qs):
    return qs.prefetch_related(Prefetch('skills', queryset=JobSkill.objects.only('job_id', 'skill_id', 'label')))


def _pool(user, ctx):
    """Présélection : ce qui a une chance réelle de correspondre, les plus récentes d'abord."""
    cond = Q()
    if ctx.occupation_ids:
        cond |= Q(occupation_id__in=ctx.occupation_ids)
    if ctx.domain_ids:
        cond |= Q(occupation__domain_id__in=ctx.domain_ids)
    if ctx.skill_ids:
        cond |= Q(skills__skill_id__in=ctx.skill_ids)
    for token in list(ctx.title_tokens)[:12]:
        cond |= Q(title__unaccent__icontains=token)
    qs = visible_jobs(user).filter(cond)
    if ctx.contract_types:
        qs = qs.filter(Q(contract_type__in=ctx.contract_types) | Q(contract_type=''))
    if ctx.work_modes == ['remote']:
        qs = qs.filter(work_mode='remote')
    excluded = excluded_job_ids(user)
    if excluded:
        qs = qs.exclude(pk__in=excluded)
    ids = list(qs.order_by('-published_at').values_list('pk', flat=True).distinct()[:POOL_SIZE * 2])
    return ids


def score_jobs(jobs, ctx):
    typical = {}
    return [(job, engine.score(job, ctx, typical)) for job in jobs]


def recommendations(user, limit=20, offset=0, min_score=35):
    """[(job, détail du score)], triées par score puis fraîcheur ; + indicateur profil exploitable."""
    ctx = engine.load_candidate(user)
    if not profile_ready(ctx):
        return [], False, 0
    excluded = sorted(str(pk) for pk in excluded_job_ids(user))
    key = f'reco:{user.pk}:{_signature(ctx)}:{hashlib.sha1("|".join(excluded).encode()).hexdigest()[:10]}'
    ranked = cache.get(key)
    if ranked is None:
        ids = _pool(user, ctx)
        jobs = with_skills(Job.objects.filter(pk__in=ids).select_related('occupation', 'city', 'company',
                                                                           'provider'))
        scored = [(job, detail) for job, detail in score_jobs(jobs, ctx) if detail['score'] >= min_score]
        scored.sort(key=lambda pair: (pair[1]['score'], pair[0].published_at or timezone.now()), reverse=True)
        ranked = [(str(job.pk), detail) for job, detail in scored[:POOL_SIZE]]
        try:
            cache.set(key, ranked, CACHE_SECONDS)
        except Exception as exc:    # cache indisponible : on sert quand même le calcul
            logger.warning('Cache des recommandations indisponible : %s', exc)
    # Une offre peut avoir disparu (expirée, masquée) depuis la mise en cache : on refiltre.
    page = ranked[offset:offset + limit]
    visible = {str(j.pk): j for j in with_skills(visible_jobs(user).filter(pk__in=[pk for pk, _ in page]))}
    return [(visible[pk], detail) for pk, detail in page if pk in visible], True, len(ranked)


def match_for(user, job):
    ctx = engine.load_candidate(user)
    return engine.score(job, ctx, {})


def sort_by_match(user, qs, limit, offset):
    """Tri « meilleur match » d'une recherche : on score les plus pertinentes et on les ordonne."""
    ctx = engine.load_candidate(user)
    jobs = list(with_skills(qs)[:MATCH_SORT_POOL])
    scored = score_jobs(jobs, ctx)
    scored.sort(key=lambda pair: pair[1]['score'], reverse=True)
    return scored[offset:offset + limit], len(scored)


ANALYSIS_POOL = 150      # offres examinées pour l'analyse de compétences
ANALYSIS_TOP = 8         # compétences retenues par catégorie


def skill_analysis(user):
    """
    Analyse déterministe des compétences : compare les compétences réelles du candidat à celles
    réellement demandées par les offres qu'il vise (métiers/domaines/compétences de son profil).
    Ne fabrique rien — tout vient des offres publiées et du profil. Renvoie forces, lacunes et couverture.
    """
    ctx = engine.load_candidate(user)
    if not profile_ready(ctx):
        return {'profile_ready': False, 'jobs_considered': 0, 'strengths': [], 'gaps': [], 'coverage': None}
    ids = _pool(user, ctx)[:ANALYSIS_POOL]
    jobs = list(with_skills(Job.objects.filter(pk__in=ids).select_related('occupation')))
    typical = {}
    demand = {}   # clé normalisée -> {'label', 'count', 'required', 'has'}
    for job in jobs:
        wanted, _ = engine.job_skills(job, typical)
        seen = set()
        for skill_id, label in wanted:
            key = engine.normalize(label)
            if not key or key in seen:
                continue
            seen.add(key)
            row = demand.setdefault(key, {'label': ctx.skill_names.get(key, label), 'count': 0,
                                          'has': (skill_id in ctx.skill_ids) or (key in ctx.skill_keys)})
            row['count'] += 1
    if not demand:
        return {'profile_ready': True, 'jobs_considered': len(jobs), 'strengths': [], 'gaps': [], 'coverage': None}
    ordered = sorted(demand.values(), key=lambda r: (-r['count'], r['label'].lower()))
    strengths = [{'label': r['label'], 'count': r['count']} for r in ordered if r['has']][:ANALYSIS_TOP]
    gaps = [{'label': r['label'], 'count': r['count']} for r in ordered if not r['has']][:ANALYSIS_TOP]
    # Couverture : part des compétences vraiment recherchées (≥ 2 offres) que le candidat possède déjà.
    recurring = [r for r in demand.values() if r['count'] >= 2] or list(demand.values())
    coverage = round(100 * sum(1 for r in recurring if r['has']) / len(recurring))
    return {'profile_ready': True, 'jobs_considered': len(jobs), 'strengths': strengths, 'gaps': gaps,
            'coverage': coverage}


def record_signal(user, job, kind):
    MatchSignal.objects.get_or_create(user=user, job=job, kind=kind)


def undo_signal(user, job, kind):
    MatchSignal.objects.filter(user=user, job=job, kind=kind).delete()


# ------------------------------------------------------------------ alertes
FREQUENCY_DELAY = {SavedSearch.Frequency.INSTANT: timezone.timedelta(minutes=10),
                   SavedSearch.Frequency.DAILY: timezone.timedelta(hours=23),
                   SavedSearch.Frequency.WEEKLY: timezone.timedelta(days=6, hours=23)}
ALERT_MAX_JOBS = 10


def due_alerts(now=None):
    now = now or timezone.now()
    qs = SavedSearch.objects.filter(notify=True, active=True, user__status='active').select_related('user')
    for alert in qs:
        if alert.last_run_at is None or alert.last_run_at <= now - FREQUENCY_DELAY[alert.frequency]:
            yield alert


def new_jobs_for(alert, since):
    qs, _ = search(alert.user, alert.query or {})
    return list(qs.filter(created_at__gt=since)[:ALERT_MAX_JOBS])


def run_alert(alert, now=None):
    """Envoie les offres parues depuis le dernier passage. Premier passage : on ne fait que dater le départ
    (pas de rafale d'anciennes offres à la création de l'alerte)."""
    now = now or timezone.now()
    since = alert.last_run_at or alert.created_at
    jobs = new_jobs_for(alert, since)
    alert.last_run_at = now
    alert.save(update_fields=['last_run_at', 'updated_at'])
    if not jobs:
        return 0
    from kenno.notifications.services import notify
    user = alert.user
    ctx = engine.load_candidate(user)
    typical = {}
    rows = []
    for job in jobs:
        detail = engine.score(job, ctx, typical) if profile_ready(ctx) else None
        rows.append({'id': str(job.pk), 'title': job.title, 'company_name': job.company_name,
                     'city': job.city.name if job.city_id else ('' if job.work_mode == 'remote' else
                                                                 job.location_label),
                     'salary': job.salary_label, 'match_score': detail['score'] if detail else None,
                     'url': f"{_frontend()}/offres/{job.pk}"})
    title = f'{len(rows)} nouvelle(s) offre(s) pour « {alert.label} »'
    notify(user, 'job_alert', title, ', '.join(r['title'] for r in rows[:3]), target='saved_search',
           target_id=alert.pk, data={'jobs': [r['id'] for r in rows]}, channels=alert.channels or None,
           email=('job_alert_digest', title, {'jobs': rows,
                                              'cta_url': f'{_frontend()}/recherche?alerte={alert.pk}'}))
    return len(rows)


def _frontend():
    from django.conf import settings
    return settings.FRONTEND_URL.rstrip('/')
