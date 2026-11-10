"""
Matching candidat ↔ offre, explicable et identique pour le candidat et le recruteur.

Score sur 100, six critères pondérés. Chaque critère renvoie son statut (met / partial / missing / unknown) et une
phrase lisible. Une information absente (offre sans salaire, sans compétences…) vaut un score NEUTRE signalé
« non précisé » — jamais un plein score par défaut. Le score n'est qu'une aide : aucun tri ni rejet automatique
n'est fait côté recruteur.
"""
import math
from dataclasses import dataclass, field

from kenno.catalog.models import OccupationSkill, normalize

WEIGHTS = {'occupation': 30, 'skills': 30, 'location': 15, 'contract': 10, 'level': 10, 'salary': 5}
LEVELS = ['student', 'junior', 'mid', 'senior', 'expert']
LABELS = {'occupation': 'Métier', 'skills': 'Compétences', 'location': 'Lieu', 'contract': 'Contrat',
          'level': 'Niveau', 'salary': 'Salaire'}


@dataclass
class CandidateContext:
    """Tout ce qu'il faut savoir du candidat, chargé une fois (réutilisé pour scorer des centaines d'offres)."""
    skill_ids: set = field(default_factory=set)
    skill_keys: set = field(default_factory=set)
    skill_names: dict = field(default_factory=dict)
    occupation_ids: set = field(default_factory=set)
    domain_ids: set = field(default_factory=set)
    title_tokens: set = field(default_factory=set)
    contract_types: list = field(default_factory=list)
    work_modes: list = field(default_factory=list)
    lat: float | None = None
    lng: float | None = None
    radius_km: int = 30
    level: str = ''
    salary_min: int | None = None


def _tokens(text):
    return {t for t in normalize_words(text) if len(t) > 2}


def normalize_words(text):
    import re
    import unicodedata
    plain = unicodedata.normalize('NFKD', str(text or '')).encode('ascii', 'ignore').decode().lower()
    return re.findall(r'[a-z0-9+#]+', plain)


def load_candidate(user):
    from kenno.candidates.models import CandidateProfile
    ctx = CandidateContext()
    profile = (CandidateProfile.objects.select_related('city', 'preferences__city')
               .filter(user=user).first())
    if profile is None:
        return ctx
    for s in profile.skills.select_related('skill'):
        if s.skill_id:
            ctx.skill_ids.add(s.skill_id)
        ctx.skill_keys.add(normalize(s.name))
        ctx.skill_names[normalize(s.name)] = s.name
    prefs = getattr(profile, 'preferences', None)
    if prefs:
        occupations = list(prefs.occupations.select_related('domain'))
        ctx.occupation_ids = {o.pk for o in occupations}
        ctx.domain_ids = {o.domain_id for o in occupations if o.domain_id} | set(prefs.domains.values_list('pk',
                                                                                                         flat=True))
        for o in occupations:
            ctx.title_tokens |= _tokens(o.label)
        ctx.contract_types = list(prefs.contract_types or [])
        ctx.work_modes = list(prefs.work_modes or [])
        city = prefs.city or (None if prefs.city_text else profile.city)
        ctx.radius_km = prefs.radius_km or 30
        ctx.salary_min = prefs.salary_min
        for kw in prefs.keywords or []:
            ctx.title_tokens |= _tokens(kw)
    else:
        city = profile.city
    if city and city.latitude is not None:
        ctx.lat, ctx.lng = city.latitude, city.longitude
    ctx.title_tokens |= _tokens(profile.headline)
    ctx.level = profile.experience_level
    return ctx


def distance_km(lat1, lng1, lat2, lng2):
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = math.radians(lat2 - lat1), math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(a))


def _component(key, ratio, status, detail):
    weight = WEIGHTS[key]
    return {'key': key, 'label': LABELS[key], 'weight': weight, 'score': round(weight * max(0.0, min(1.0, ratio))),
            'status': status, 'detail': detail}


def job_skills(job, typical_cache=None):
    """Compétences de l'offre ; si elle n'en cite presque pas, celles du cœur de métier ROME complètent."""
    explicit = [(js.skill_id, js.label) for js in job.skills.all()]
    if len(explicit) >= 3 or not job.occupation_id:
        return explicit, False
    if typical_cache is not None and job.occupation_id in typical_cache:
        typical = typical_cache[job.occupation_id]
    else:
        typical = [(t.skill_id, t.label) for t in OccupationSkill.objects.filter(
            occupation_id=job.occupation_id, core=True, skill__isnull=False)[:12]]
        if typical_cache is not None:
            typical_cache[job.occupation_id] = typical
    return explicit + [t for t in typical if t[0] not in {e[0] for e in explicit}], bool(typical)


def score(job, ctx, typical_cache=None):
    comps = []
    # 1. Métier
    if ctx.occupation_ids and job.occupation_id in ctx.occupation_ids:
        comps.append(_component('occupation', 1, 'met', f'Métier visé : {job.occupation.label}'))
    elif ctx.domain_ids and job.occupation_id and job.occupation.domain_id in ctx.domain_ids:
        comps.append(_component('occupation', 0.6, 'partial', f'Même domaine : {job.occupation.label}'))
    else:
        overlap = ctx.title_tokens & _tokens(job.title)
        if not ctx.title_tokens:
            comps.append(_component('occupation', 0.5, 'unknown', 'Indiquez vos métiers visés pour affiner'))
        elif overlap:
            comps.append(_component('occupation', min(1.0, 0.4 + 0.2 * len(overlap)), 'partial',
                                    'Intitulé proche de vos métiers visés'))
        else:
            comps.append(_component('occupation', 0, 'missing', 'Hors de vos métiers visés'))
    # 2. Compétences
    wanted, completed = job_skills(job, typical_cache)
    matched, missing = [], []
    for skill_id, label in wanted:
        if (skill_id and skill_id in ctx.skill_ids) or normalize(label) in ctx.skill_keys:
            matched.append(label)
        else:
            missing.append(label)
    if not wanted:
        comps.append(_component('skills', 0.5, 'unknown', 'Compétences non précisées dans l’offre'))
    else:
        ratio = len(matched) / len(wanted)
        comps.append(_component('skills', ratio, 'met' if ratio >= 0.7 else 'partial' if matched else 'missing',
                                f'{len(matched)} sur {len(wanted)} compétences' +
                                (' (dont compétences types du métier)' if completed else '')))
    # 3. Lieu
    if job.work_mode == 'remote':
        ok = not ctx.work_modes or 'remote' in ctx.work_modes
        comps.append(_component('location', 1 if ok else 0.5, 'met' if ok else 'partial', 'Télétravail complet'))
    elif job.latitude is None or ctx.lat is None:
        comps.append(_component('location', 0.5, 'unknown',
                                'Lieu non précisé' if job.latitude is None else 'Indiquez votre ville pour affiner'))
    else:
        d = distance_km(ctx.lat, ctx.lng, job.latitude, job.longitude)
        if d <= ctx.radius_km:
            comps.append(_component('location', 1 - 0.3 * d / max(ctx.radius_km, 1), 'met', f'À {round(d)} km'))
        elif d <= ctx.radius_km * 2:
            comps.append(_component('location', 0.4, 'partial', f'À {round(d)} km (au-delà de votre rayon)'))
        else:
            comps.append(_component('location', 0, 'missing', f'À {round(d)} km'))
    # 4. Contrat
    if not job.contract_type or not ctx.contract_types:
        comps.append(_component('contract', 0.5, 'unknown', 'Contrat non précisé' if not job.contract_type
                                else 'Indiquez les contrats recherchés'))
    elif job.contract_type in ctx.contract_types:
        comps.append(_component('contract', 1, 'met', job.get_contract_type_display()))
    else:
        comps.append(_component('contract', 0, 'missing', f'{job.get_contract_type_display()} (hors de vos choix)'))
    # 5. Niveau
    if not job.experience_level or not ctx.level:
        comps.append(_component('level', 0.5, 'unknown', 'Niveau non précisé'))
    else:
        gap = abs(LEVELS.index(job.experience_level) - LEVELS.index(ctx.level))
        comps.append(_component('level', 1 if gap == 0 else 0.5 if gap == 1 else 0,
                                'met' if gap == 0 else 'partial' if gap == 1 else 'missing',
                                job.get_experience_level_display()))
    # 6. Salaire
    top = job.salary_max or job.salary_min
    if not top or job.salary_period not in ('', 'year') or not ctx.salary_min:
        comps.append(_component('salary', 0.5, 'unknown', 'Salaire non précisé' if not top
                                else 'Indiquez votre salaire minimum'))
    elif top >= ctx.salary_min:
        comps.append(_component('salary', 1, 'met', 'Dans vos attentes'))
    else:
        comps.append(_component('salary', 0, 'missing', 'En dessous de votre minimum'))
    total = sum(c['score'] for c in comps)
    return {'score': total, 'level': 'excellent' if total >= 75 else 'good' if total >= 55 else 'fair' if total >= 35
            else 'low', 'components': comps, 'skills_matched': matched, 'skills_missing': missing[:12]}
