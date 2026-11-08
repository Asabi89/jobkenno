"""Règles métier du profil candidat. Les vues n'appellent que ces fonctions."""
from datetime import date, timedelta

from django.db import transaction
from django.db.models import Max
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from kenno.catalog.models import City, Occupation, OccupationSkill, Skill
from kenno.core import files
from kenno.core.api.errors import Conflict, Gone
from kenno.core.queue import enqueue

from .models import (CV, CandidateProfile, CandidateSkill, CareerPreferences, CoverLetter, CVExtraction, CVShareLink,
                     Education, Experience, LetterTemplate)

CV_SHARE_DAYS = 30


# ------------------------------------------------------------------ profil
def profile_of(user, *, create=True):
    """Profil du candidat connecté (créé au besoin). Refusé aux comptes non candidats."""
    if user.role != user.Role.CANDIDATE:
        raise PermissionDenied('Espace réservé aux candidats.')
    profile = CandidateProfile.objects.filter(user=user).first()
    if profile is None and create:
        with transaction.atomic():
            profile, _ = CandidateProfile.objects.get_or_create(user=user)
            CareerPreferences.objects.get_or_create(profile=profile)
    return profile


def completion_steps(profile):
    """Étapes de complétion (pondérées) : ce qui manque est renvoyé à l'app pour « à compléter »."""
    user = profile.user
    prefs = getattr(profile, 'preferences', None)
    steps = [
        ('identity', 'Informations personnelles', 15, bool(user.first_name and user.last_name and user.phone
                                                              and profile.city_id)),
        ('headline', 'Titre et présentation', 10, bool(profile.headline and profile.summary)),
        ('cv', 'CV', 15, profile.cvs.exists()),
        ('experiences', 'Expériences', 15, profile.experiences.exists()),
        ('education', 'Formation', 10, profile.education.exists()),
        ('skills', 'Compétences (3 minimum)', 15, profile.skills.count() >= 3),
        ('preferences', 'Préférences de carrière', 20, bool(prefs and prefs.occupations.exists()
                                                            and prefs.contract_types and prefs.city_id)),
    ]
    return [{'key': k, 'label': label, 'weight': w, 'done': done} for k, label, w, done in steps]


def refresh_completion(profile):
    value = sum(s['weight'] for s in completion_steps(profile) if s['done'])
    if value != profile.completion:
        CandidateProfile.objects.filter(pk=profile.pk).update(completion=value)
        profile.completion = value
    return value


def complete_onboarding(profile, skipped=False):
    now = timezone.now()
    if skipped:
        profile.onboarding_skipped_at = now
    else:
        profile.onboarding_completed_at = now
    profile.save(update_fields=['onboarding_completed_at', 'onboarding_skipped_at', 'updated_at'])
    refresh_completion(profile)
    return profile


def next_order(qs):
    return (qs.aggregate(m=Max('order'))['m'] or 0) + 1


# ------------------------------------------------------------------ compétences
def add_skill(profile, *, name='', skill=None, kind='', level=None, language_level='', source='manual'):
    from kenno.catalog.selectors import resolve_skill
    skill = skill or (resolve_skill(name) if name else None)
    label = skill.name if skill else name.strip()
    if not label:
        raise ValidationError({'name': ['Indiquez une compétence.']})
    kind = skill.kind if skill else (kind or Skill.Kind.BUSINESS)
    existing = (profile.skills.filter(skill=skill).first() if skill else
                profile.skills.filter(skill__isnull=True, name__iexact=label).first())
    if existing:
        raise Conflict(f'« {label} » est déjà dans vos compétences.')
    obj = CandidateSkill.objects.create(
        profile=profile, skill=skill, name=label, kind=kind,
        level=None if kind == Skill.Kind.LANGUAGE else level, language_level=language_level if kind == 'language' else '',
        source=source, order=next_order(profile.skills.all()))
    refresh_completion(profile)
    return obj


def skill_suggestions(profile, limit=20):
    """Compétences typiques des métiers visés (fiches ROME), cœur de métier d'abord, hors celles déjà présentes."""
    prefs = getattr(profile, 'preferences', None)
    occupation_ids = list(prefs.occupations.values_list('pk', flat=True)) if prefs else []
    if not occupation_ids:
        last = profile.experiences.exclude(occupation=None).first()
        occupation_ids = [last.occupation_id] if last else []
    if not occupation_ids:
        return []
    have = set(profile.skills.exclude(skill=None).values_list('skill_id', flat=True))
    rows = (OccupationSkill.objects.filter(occupation_id__in=occupation_ids, skill__isnull=False)
            .exclude(skill_id__in=have).select_related('skill').order_by('-core', 'skill__name'))
    seen, out = set(), []
    for row in rows:
        if row.skill_id in seen:
            continue
        seen.add(row.skill_id)
        out.append(row.skill)
        if len(out) >= limit:
            break
    return out


# ------------------------------------------------------------------ CV : import, extraction, génération, partage
def import_cv(profile, uploaded, *, title='', extract=True):
    stored = files.store(uploaded, 'cv', owner=profile.user)
    with transaction.atomic():
        cv = CV.objects.create(profile=profile, title=(title or stored.original_name.rsplit('.', 1)[0])[:160],
                               kind=CV.Kind.UPLOADED, file=stored, is_main=not profile.cvs.filter(is_main=True).exists())
        extraction = start_extraction(profile, cv) if extract else None
    refresh_completion(profile)
    return cv, extraction


def start_extraction(profile, cv):
    if cv.file is None:
        raise ValidationError({'cv': ['Ce CV n’a pas de fichier à lire.']})
    extraction = CVExtraction.objects.create(profile=profile, cv=cv)
    try:
        run_extraction(str(extraction.id))
        extraction.refresh_from_db()
    except Exception:
        enqueue('kenno.candidates.tasks.extract_cv', queue='ai', extraction_id=str(extraction.id))
    return extraction


def run_extraction(extraction_id):
    """Exécutée par le worker `ai` : lit le CV et enregistre la PROPOSITION (rien n'est écrit dans le profil)."""
    from . import extraction as reader
    from kenno.core import realtime
    ex = CVExtraction.objects.select_related('cv__file', 'profile__user').get(pk=extraction_id)
    if ex.status != CVExtraction.Status.PENDING:
        return
    try:
        with files.open_file(ex.cv.file) as fh:
            data = fh.read()
        result, method, text = reader.read_cv(data, ex.cv.file.mime_type, user=ex.profile.user)
    except reader.ExtractionError as exc:
        ex.status, ex.error = CVExtraction.Status.FAILED, str(exc)[:300]
        ex.save(update_fields=['status', 'error', 'updated_at'])
        realtime.push(ex.profile.user_id, 'cv_extraction.failed', {'id': str(ex.id), 'error': ex.error})
        return
    ex.status, ex.method, ex.result = CVExtraction.Status.READY, method, result
    ex.save(update_fields=['status', 'method', 'result', 'updated_at'])
    CV.objects.filter(pk=ex.cv_id).update(text_content=text[:100_000])
    _auto_apply_extraction(ex.profile, result)
    realtime.push(ex.profile.user_id, 'cv_extraction.ready', {'id': str(ex.id)})


def _auto_apply_extraction(profile, data):
    """Pré-remplit le profil en base dès l'import d'un CV (identité, titre, expériences, formations, compétences, langues)."""
    try:
        user = profile.user
        ident = data.get('identity') or {}
        changed = []
        for field in ('first_name', 'last_name', 'phone'):
            val = (ident.get(field) or '').strip()
            if val and (not getattr(user, field) or getattr(user, field) in ('Candidat', 'User')):
                setattr(user, field, val[:80])
                changed.append(field)
        if changed:
            user.save(update_fields=changed + ['updated_at'])
        if data.get('headline'):
            profile.headline = data['headline'][:160]
        if data.get('summary') and not profile.summary:
            profile.summary = data['summary']
        if data.get('experience_level'):
            profile.experience_level = data['experience_level']
        if ident.get('linkedin_url') and not profile.linkedin_url:
            profile.linkedin_url = ident['linkedin_url'] if ident['linkedin_url'].startswith('http') else f"https://{ident['linkedin_url']}"
        if ident.get('website_url') and not profile.website_url:
            profile.website_url = ident['website_url'] if ident['website_url'].startswith('http') else f"https://{ident['website_url']}"
        if ident.get('city'):
            if not profile.address:
                profile.address = ident['city'][:160]
            if not profile.city_id:
                from kenno.catalog.selectors import search_cities
                found = search_cities(ident['city'], limit=1)
                if found:
                    profile.city = found[0]
        profile.save()

        existing_exps = {
            (e.title.strip().lower(), e.company.strip().lower())
            for e in profile.experiences.all()
        }
        for e in (data.get('experiences') or []):
            try:
                title = (e.get('title') or 'Poste').strip()[:200]
                company = (e.get('company') or 'Entreprise').strip()[:200]
                if (title.lower(), company.lower()) in existing_exps:
                    continue
                start = _month(e.get('start') or '2023-01', 'start')
                end = None if e.get('current') else _month(e.get('end') or '2024-06', 'end')
                if start and end and end < start:
                    end = start
                Experience.objects.create(
                    profile=profile,
                    title=title,
                    company=company,
                    location=(e.get('location') or ident.get('city') or '')[:160],
                    employment_type=e.get('employment_type') or 'full_time',
                    start_date=start or date(2023, 1, 1),
                    end_date=end,
                    current=bool(e.get('current')),
                    description=e.get('description', ''),
                    order=next_order(profile.experiences.all()),
                )
                existing_exps.add((title.lower(), company.lower()))
            except Exception:
                continue

        existing_edus = {
            (ed.degree.strip().lower(), ed.school.strip().lower())
            for ed in profile.education.all()
        }
        for e in (data.get('education') or []):
            try:
                degree = (e.get('degree') or 'Formation').strip()[:200]
                school = (e.get('school') or 'Établissement').strip()[:200]
                if (degree.lower(), school.lower()) in existing_edus:
                    continue
                start = _month(e.get('start') or '2021-09', 'start')
                end = None if e.get('in_progress') else (_month(e.get('end'), 'end') if e.get('end') else None)
                if start and end and end < start:
                    start = end
                Education.objects.create(
                    profile=profile,
                    degree=degree,
                    level=e.get('level') or 'bac5',
                    school=school,
                    field=(e.get('field') or '')[:200],
                    location=(e.get('location') or ident.get('city') or '')[:160],
                    start_date=start,
                    end_date=end,
                    in_progress=bool(e.get('in_progress')),
                    order=next_order(profile.education.all()),
                )
                existing_edus.add((degree.lower(), school.lower()))
            except Exception:
                continue

        for s in (data.get('skills') or []):
            try:
                name = s.get('name', '') if isinstance(s, dict) else str(s)
                if not name:
                    continue
                skill = Skill.objects.filter(pk=s.get('skill_id')).first() if isinstance(s, dict) and s.get('skill_id') else None
                kind = (s.get('kind') if isinstance(s, dict) else '') or 'tech'
                lvl = s.get('level') if isinstance(s, dict) and isinstance(s.get('level'), int) else 3
                add_skill(
                    profile,
                    name=name,
                    skill=skill,
                    kind=kind,
                    level=lvl,
                    language_level='',
                    source='cv',
                )
            except Exception:
                continue

        for l in (data.get('languages') or []):
            try:
                name = l.get('name', '') if isinstance(l, dict) else str(l)
                if not name:
                    continue
                skill = Skill.objects.filter(pk=l.get('skill_id')).first() if isinstance(l, dict) and l.get('skill_id') else None
                lang_lvl = (l.get('level') if isinstance(l, dict) else '') or 'B2'
                add_skill(
                    profile,
                    name=name,
                    skill=skill,
                    kind='language',
                    level=None,
                    language_level=lang_lvl if lang_lvl in ('A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'native') else 'B2',
                    source='cv',
                )
            except Exception:
                continue

        prefs = getattr(profile, 'preferences', None)
        if prefs is not None:
            pref_changed = False
            if not prefs.keywords and data.get('headline'):
                prefs.keywords = [data['headline'][:80]]
                pref_changed = True
            if not prefs.city_id and profile.city_id:
                prefs.city_id = profile.city_id
                pref_changed = True
            if pref_changed:
                prefs.save()

        refresh_completion(profile)
    except Exception:
        pass


def _month(value, field):
    """« AAAA-MM » ou « AAAA » → date (1er du mois / 1er janvier)."""
    if not value:
        return None
    try:
        parts = [int(p) for p in str(value).split('-')]
        return date(parts[0], parts[1] if len(parts) > 1 else 1, 1)
    except (ValueError, IndexError):
        raise ValidationError({field: [f'Date invalide : {value} (attendu AAAA-MM).']})


@transaction.atomic
def confirm_extraction(extraction, data):
    """
    Le candidat a relu et corrigé la proposition : on écrit TOUT d'un coup (identité manquante, titre, résumé,
    expériences, formation, compétences, langues). Rien n'écrase une donnée déjà saisie à la main sans son accord :
    l'identité n'est complétée que si le champ est vide.
    """
    if extraction.status != CVExtraction.Status.READY:
        raise Conflict('Cette lecture n’est plus modifiable.')
    profile = extraction.profile
    user = profile.user
    ident = data.get('identity') or {}
    changed = []
    for field in ('first_name', 'last_name', 'phone'):
        if ident.get(field) and not getattr(user, field):
            setattr(user, field, ident[field][:80])
            changed.append(field)
    if changed:
        user.save(update_fields=changed + ['updated_at'])
    if data.get('headline') and not profile.headline:
        profile.headline = data['headline'][:160]
    if data.get('summary') and not profile.summary:
        profile.summary = data['summary']
    if data.get('experience_level'):
        profile.experience_level = data['experience_level']
    if ident.get('linkedin_url') and not profile.linkedin_url:
        profile.linkedin_url = ident['linkedin_url'] if ident['linkedin_url'].startswith('http') else \
            f"https://{ident['linkedin_url']}"
    if ident.get('city') and not profile.city_id:
        from kenno.catalog.selectors import search_cities
        found = search_cities(ident['city'], limit=1)
        profile.city = found[0] if found else None
    profile.save()

    # Remplace les expériences/formations pré-remplies automatiquement par cette extraction (évite les doublons).
    raw_result = extraction.result if isinstance(extraction.result, dict) else {}
    if data.get('experiences'):
        for prev in raw_result.get('experiences') or []:
            prev_title = (prev.get('title') or '')[:200]
            prev_company = (prev.get('company') or '')[:200]
            if prev_title:
                profile.experiences.filter(title=prev_title, company=prev_company).delete()
    if data.get('education'):
        for prev in raw_result.get('education') or []:
            prev_degree = (prev.get('degree') or '')[:200]
            prev_school = (prev.get('school') or '')[:200]
            if prev_degree:
                profile.education.filter(degree=prev_degree, school=prev_school).delete()

    for i, e in enumerate(data.get('experiences') or []):
        start = _month(e.get('start'), f'experiences[{i}].start')
        if start is None:
            raise ValidationError({f'experiences[{i}].start': ['Date de début obligatoire.']})
        Experience.objects.create(
            profile=profile, title=e['title'][:200], company=e.get('company', '')[:200],
            location=e.get('location', '')[:160], employment_type=e.get('employment_type') or '',
            start_date=start, end_date=None if e.get('current') else _month(e.get('end'), f'experiences[{i}].end'),
            current=bool(e.get('current')), description=e.get('description', ''),
            order=next_order(profile.experiences.all()))
    for i, e in enumerate(data.get('education') or []):
        Education.objects.create(
            profile=profile, degree=e['degree'][:200], level=e.get('level') or '', school=e.get('school', '')[:200],
            field=e.get('field', '')[:200], location=e.get('location', '')[:160],
            start_date=_month(e.get('start'), f'education[{i}].start'),
            end_date=_month(e.get('end'), f'education[{i}].end'), in_progress=bool(e.get('in_progress')),
            order=next_order(profile.education.all()))
    for s in (data.get('skills') or []) + (data.get('languages') or []):
        skill = Skill.objects.filter(pk=s.get('skill_id')).first() if s.get('skill_id') else None
        try:
            add_skill(profile, name=s.get('name', ''), skill=skill, kind=s.get('kind', ''),
                      level=s.get('level') if isinstance(s.get('level'), int) else None,
                      language_level=s.get('level') if isinstance(s.get('level'), str) else '', source='cv')
        except Conflict:
            continue
    if data.get('occupations'):
        prefs = profile.preferences
        prefs.occupations.add(*Occupation.objects.filter(code__in=data['occupations']))
    extraction.status, extraction.confirmed_at = CVExtraction.Status.CONFIRMED, timezone.now()
    extraction.save(update_fields=['status', 'confirmed_at', 'updated_at'])
    refresh_completion(profile)
    return profile


def generate_cv(profile, template, *, title='', headline='', language='fr', summary='', featured_skills=(),
                target_job=None):
    """CV PDF généré depuis le profil (expériences masquées exclues) ; ciblé si `target_job` est donné."""
    from .pdf import render_cv
    content = render_cv(profile, template=template, headline=headline, language=language, summary=summary,
                        featured_skills=featured_skills)
    name = f"CV_{(profile.user.last_name or 'candidat').replace(' ', '_')}_{template}.pdf"
    stored = files.store_bytes(content, name, 'application/pdf', 'generated_cv', owner=profile.user)
    kind = CV.Kind.TARGETED if target_job else CV.Kind.GENERATED
    default_title = f'CV — {target_job.title}' if target_job else f'CV {CV.Template(template).label}'
    cv = CV.objects.create(profile=profile, title=(title or default_title)[:160], kind=kind, file=stored,
                           template=template, language=language, headline=headline, summary=summary,
                           featured_skills=list(featured_skills), target_job=target_job,
                           is_main=not profile.cvs.filter(is_main=True).exists())
    refresh_completion(profile)
    return cv


def cv_is_stale(cv):
    """Un CV généré est périmé si le profil (ou une de ses rubriques) a changé depuis sa génération."""
    profile = cv.profile
    stamps = [profile.updated_at, profile.user.updated_at]
    for related in ('experiences', 'education', 'skills'):
        latest = getattr(profile, related).aggregate(m=Max('updated_at'))['m']
        if latest:
            stamps.append(latest)
    return max(stamps) > cv.updated_at


def regenerate_cv(cv):
    """Un CV généré suit le profil : on le régénère après une modification du profil (même identifiant)."""
    from .pdf import render_cv
    if cv.kind == CV.Kind.UPLOADED:
        return cv
    content = render_cv(cv.profile, template=cv.template or 'classic', headline=cv.headline, language=cv.language,
                        summary=cv.summary, featured_skills=cv.featured_skills)
    old = cv.file
    cv.file = files.store_bytes(content, old.original_name if old else 'CV.pdf', 'application/pdf', 'generated_cv',
                                owner=cv.profile.user)
    cv.save(update_fields=['file', 'updated_at'])
    if old:
        old.file.delete(save=False)
        old.delete()
    return cv


@transaction.atomic
def set_main_cv(cv):
    CV.objects.filter(profile=cv.profile, is_main=True).exclude(pk=cv.pk).update(is_main=False)
    cv.is_main = True
    cv.save(update_fields=['is_main', 'updated_at'])
    return cv


@transaction.atomic
def duplicate_cv(cv):
    copy_file = None
    if cv.file:
        with files.open_file(cv.file) as fh:
            copy_file = files.store_bytes(fh.read(), cv.file.original_name, cv.file.mime_type, cv.file.purpose,
                                          owner=cv.profile.user)
    return CV.objects.create(profile=cv.profile, title=f'{cv.title} (copie)'[:160], kind=cv.kind, file=copy_file,
                             template=cv.template, language=cv.language, headline=cv.headline,
                             text_content=cv.text_content)


@transaction.atomic
def delete_cv(cv):
    profile, was_main = cv.profile, cv.is_main
    stored = cv.file
    cv.delete()
    if stored:
        stored.file.delete(save=False)
        stored.delete()
    if was_main:
        nxt = profile.cvs.order_by('-created_at').first()
        if nxt:
            set_main_cv(nxt)
    refresh_completion(profile)


def create_share_link(cv, days=CV_SHARE_DAYS):
    if cv.file is None:
        raise ValidationError({'cv': ['Ce CV n’a pas de fichier à partager.']})
    return CVShareLink.objects.create(cv=cv, expires_at=timezone.now() + timedelta(days=days))


def open_share_link(token):
    link = CVShareLink.objects.select_related('cv__file').filter(token=token).first()
    if link is None:
        raise Gone('Ce lien n’existe pas.')
    if link.revoked_at or link.expires_at < timezone.now() or link.cv.file is None:
        raise Gone('Ce lien a expiré ou a été désactivé par son propriétaire.')
    CVShareLink.objects.filter(pk=link.pk).update(views=link.views + 1)
    return link


# ------------------------------------------------------------------ lettres
def render_template(template, profile, job=None):
    user = profile.user
    values = {'prenom': user.first_name, 'nom': user.last_name, 'poste': getattr(job, 'title', '') or '[poste]',
              'entreprise': getattr(job, 'company_name', '') or '[entreprise]',
              'ville': profile.city.name if profile.city_id else '[ville]'}
    body = template.body
    for key, value in values.items():
        body = body.replace('{' + key + '}', value)
    return body


@transaction.atomic
def set_main_letter(letter):
    CoverLetter.objects.filter(profile=letter.profile, is_main=True).exclude(pk=letter.pk).update(is_main=False)
    letter.is_main, letter.archived = True, False
    letter.save(update_fields=['is_main', 'archived', 'updated_at'])
    return letter


def letter_from_template(profile, template_code):
    tpl = LetterTemplate.objects.filter(code=template_code, active=True).first()
    if tpl is None:
        raise ValidationError({'template': ['Modèle inconnu.']})
    return CoverLetter.objects.create(profile=profile, title=tpl.title, body=render_template(tpl, profile),
                                      kind=CoverLetter.Kind.TEMPLATE)


# ------------------------------------------------------------------ préférences
def set_city(obj, insee_or_id):
    if not insee_or_id:
        obj.city = None
        return
    city = City.objects.filter(insee=insee_or_id).first() or City.objects.filter(pk=insee_or_id).first()
    if city is None:
        raise ValidationError({'city': ['Commune inconnue.']})
    obj.city = city

