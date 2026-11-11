"""
Règles des candidatures côté candidat (le pipeline recruteur réutilise `set_stage` et la frise).

Envoyer : offre ouverte et à candidature Kenno, pas de candidature en cours, questions obligatoires répondues,
CV obligatoire. Le CV et la lettre sont copiés (la candidature garde ce qui a été envoyé). Puis, après commit :
accusé de réception de l'entreprise dans le fil (si activé), équipe notifiée, e-mail au candidat.
"""
from datetime import timedelta

from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from kenno.core import files
from kenno.core.api.errors import Conflict
from kenno.jobs.models import Job
from kenno.messaging import services as messaging
from kenno.messaging.models import Message, Side
from kenno.notifications.services import notify

from .models import STAGE_ORDER, Application, ApplicationAttachment, ApplicationDraft, ApplicationEvent, Stage

RELAUNCH_DELAY = timedelta(days=7)
STATUS_FOR_STAGE = {Stage.NEW: Application.Status.SENT, Stage.SCREENING: Application.Status.IN_REVIEW,
                    Stage.INTERVIEW: Application.Status.INTERVIEW, Stage.OFFER: Application.Status.OFFER,
                    Stage.HIRED: Application.Status.HIRED, Stage.REJECTED: Application.Status.REJECTED}


def _front(path):
    return f"{settings.FRONTEND_URL.rstrip('/')}{path}"


def event(application, kind, label, *, actor=None, visibility=ApplicationEvent.Visibility.BOTH, data=None):
    return ApplicationEvent.objects.create(application=application, kind=kind, label=label, actor=actor,
                                           visibility=visibility, data=data or {})


def open_job(job_id, user):
    """Offre où l'on peut postuler maintenant : publiée, non expirée, entreprise vérifiée, non masquée."""
    from django.db.models import Q

    from kenno.jobs.search import visible_jobs
    job = (Job.objects.filter(pk=job_id, status=Job.Status.PUBLISHED)
           .filter(Q(company__isnull=True) | Q(company__status='verified')).select_related('company').first())
    if job is None or (job.expires_at and job.expires_at < timezone.now()):
        raise ValidationError({'job': ['Cette offre n’est plus ouverte aux candidatures.']})
    if job.visibility == Job.Visibility.PUBLIC and not visible_jobs(user).filter(pk=job.pk).exists():
        raise ValidationError({'job': ['Cette offre n’est pas disponible.']})
    return job


def active_application(user, job):
    return Application.objects.filter(candidate=user, job=job).exclude(status=Application.Status.WITHDRAWN).first()


# ------------------------------------------------------------------ brouillons
def get_draft(user, job):
    draft, _ = ApplicationDraft.objects.get_or_create(candidate=user, job=job)
    return draft


def check_owned(user, cv=None, letter=None):
    if cv is not None and cv.profile.user_id != user.pk:
        raise ValidationError({'cv': ['CV introuvable.']})
    if letter is not None and letter.profile.user_id != user.pk:
        raise ValidationError({'letter': ['Lettre introuvable.']})


def add_draft_attachment(draft, uploaded):
    if draft.attachments.count() >= 5:
        raise ValidationError({'file': ['5 pièces jointes au maximum.']})
    stored = files.store(uploaded, 'attachment', owner=draft.candidate)
    draft.attachments.add(stored)
    return stored


# ------------------------------------------------------------------ envoi
def _frozen_answers(job, answers):
    out, missing = [], []
    for q in job.questions.all():
        value = answers.get(str(q.pk))
        empty = value is None or (isinstance(value, str) and not value.strip()) or value == []
        if empty and q.required:
            missing.append(q.label)
            continue
        if q.kind == q.Kind.CHOICE and value not in (None, '') and q.choices and value not in q.choices:
            raise ValidationError({'answers': [f'Réponse non proposée pour « {q.label} ».']})
        if q.kind == q.Kind.BOOLEAN and value is not None and not isinstance(value, bool):
            raise ValidationError({'answers': [f'Oui ou non attendu pour « {q.label} ».']})
        if q.kind == q.Kind.NUMBER and value not in (None, ''):
            try:
                value = float(value)
            except (TypeError, ValueError):
                raise ValidationError({'answers': [f'Nombre attendu pour « {q.label} ».']})
        out.append({'question_id': str(q.pk), 'question': q.label, 'kind': q.kind, 'answer': value})
    if missing:
        raise ValidationError({'answers': [f'Question obligatoire : {label}' for label in missing]})
    return out


def _copy_file(stored, owner):
    with files.open_file(stored) as fh:
        content = fh.read()
    copy = files.store_bytes(content, stored.original_name, stored.mime_type, 'attachment', owner=owner)
    return copy


def submit(user, job, *, source='kenno'):
    """Envoie la candidature à partir du brouillon de l'offre."""
    from kenno.candidates.services import profile_of
    if job.apply_method != Job.ApplyMethod.INTERNAL or not job.company_id:
        raise ValidationError({'job': ['Cette offre se postule sur le site de l’entreprise.']})
    if active_application(user, job):
        raise Conflict('Vous avez déjà postulé à cette offre.')
    draft = ApplicationDraft.objects.filter(candidate=user, job=job).select_related(
        'cv__file', 'letter').first()
    if draft is None or draft.cv is None or draft.cv.file_id is None:
        raise ValidationError({'cv': ['Choisissez le CV à envoyer.']})
    check_owned(user, draft.cv, draft.letter)
    answers = _frozen_answers(job, draft.answers or {})
    letter = (draft.letter_text or (draft.letter.body if draft.letter else '')).strip()
    from kenno.matching.services import match_for
    score = match_for(user, job)['score']
    try:
        with transaction.atomic():
            app = Application.objects.create(
                candidate=user, job=job, company=job.company, kind=Application.Kind.INTERNAL,
                status=Application.Status.SENT, stage=Stage.NEW, furthest_stage=Stage.NEW,
                cv_file=_copy_file(draft.cv.file, user), cv_title=draft.cv.title, letter_text=letter,
                answers=answers, share_profile=draft.share_profile, match_score=score, source=source[:30],
                submitted_at=timezone.now(), stage_changed_at=timezone.now())
            for stored in draft.attachments.all():
                ApplicationAttachment.objects.create(application=app, file=stored, label=stored.original_name)
            event(app, 'submitted', 'Candidature envoyée', actor=user)
            draft.delete()
            _after_submit(app)
    except IntegrityError:
        raise Conflict('Vous avez déjà postulé à cette offre.')
    from kenno.matching.models import MatchSignal
    from kenno.matching.services import record_signal
    record_signal(user, job, MatchSignal.Kind.APPLY)
    profile_of(user)
    return app


def _after_submit(app):
    from kenno.companies.models import RecruiterSettings
    job, company, user = app.job, app.company, app.candidate
    conv = messaging.conversation_for_application(app)
    ats, _ = RecruiterSettings.objects.get_or_create(company=company)
    if ats.auto_reply_enabled and ats.auto_reply_template.strip():
        body = ats.auto_reply_template.format_map(_SafeDict(
            prenom=user.first_name, nom=user.last_name, poste=job.title, entreprise=company.name))
        messaging.post(conv, Side.RECRUITER, body, kind=Message.Kind.AUTO_REPLY, notify_other=False)
    profile = getattr(user, 'candidate', None)
    skills = [s.name for s in profile.skills.all()[:6]] if profile else []
    for member in messaging.team_of(company):
        notify(member, 'application', 'Nouvelle candidature', f'{user.full_name} — {job.title}',
               target='application', target_id=app.pk,
               email=('new_application_recruiter', f'Nouvelle candidature : {job.title}', {
                   'candidate_name': user.full_name, 'job_title': job.title, 'match_score': app.match_score,
                   'candidate_headline': profile.headline if profile else '',
                   'candidate_city': profile.city.name if profile and profile.city_id else '',
                   'skills': skills, 'ats_url': _front(f'/recruteur/candidatures/{app.pk}')}))
    notify(user, 'application', 'Candidature envoyée', f'{job.title} · {company.name}', target='application',
           target_id=app.pk, push=False,
           email=('application_submitted', f'Candidature envoyée : {job.title}', {
               'job_title': job.title, 'company_name': company.name,
               'location': job.city.name if job.city_id else job.location_label,
               'submitted_at': timezone.localtime(app.submitted_at).strftime('%d/%m/%Y'),
               'cta_url': _front(f'/candidatures/{app.pk}')}))


class _SafeDict(dict):
    def __missing__(self, key):
        return '{' + key + '}'


# ------------------------------------------------------------------ offres externes
def start_external(user, job):
    """Le candidat ouvre l'offre chez l'entreprise : suivi « à finaliser » jusqu'à sa confirmation + e-mail de rappel."""
    if job.apply_method != Job.ApplyMethod.EXTERNAL or not job.apply_url:
        raise ValidationError({'job': ['Cette offre se postule sur Kenno.']})
    existing = active_application(user, job)
    if existing:
        return existing, False
    company_name = job.company.name if job.company_id else (job.external_company_name or 'l’entreprise')
    location = job.city.name if job.city_id else (job.location_label or 'France')
    app = Application.objects.create(candidate=user, job=job, company=job.company, kind=Application.Kind.EXTERNAL,
                                     status=Application.Status.TO_FINALIZE, source='externe')
    event(app, 'external_opened', 'Offre ouverte sur le site de l’entreprise', actor=user,
          visibility=ApplicationEvent.Visibility.CANDIDATE)
    notify(user, 'application', 'Candidature à finaliser', f'{job.title} · {company_name}',
           target='application', target_id=app.pk, push=False,
           email=('application_external_finalize', f'Finalisez votre candidature : {job.title}', {
               'job_title': job.title,
               'company_name': company_name,
               'location': location,
               'apply_url': job.apply_url,
               'cta_url': _front('/candidatures'),
           }))
    return app, True


def confirm_external(app):
    if app.kind != Application.Kind.EXTERNAL or app.status != Application.Status.TO_FINALIZE:
        raise Conflict('Rien à confirmer.')
    app.status, app.submitted_at = Application.Status.SENT, timezone.now()
    app.save(update_fields=['status', 'submitted_at', 'updated_at'])
    event(app, 'external_confirmed', 'Candidature envoyée sur le site de l’entreprise', actor=app.candidate,
          visibility=ApplicationEvent.Visibility.CANDIDATE)
    job = app.job
    company_name = job.company.name if job.company_id else (job.external_company_name or 'l’entreprise')
    location = job.city.name if job.city_id else (job.location_label or 'France')
    notify(app.candidate, 'application', 'Candidature externe confirmée', f'{job.title} · {company_name}',
           target='application', target_id=app.pk, push=False,
           email=('application_submitted', f'Candidature enregistrée : {job.title}', {
               'job_title': job.title,
               'company_name': company_name,
               'location': location,
               'submitted_at': timezone.localtime(app.submitted_at).strftime('%d/%m/%Y'),
               'cta_url': _front('/candidatures'),
           }))
    from kenno.matching.models import MatchSignal
    from kenno.matching.services import record_signal
    record_signal(app.candidate, app.job, MatchSignal.Kind.APPLY)
    return app


# ------------------------------------------------------------------ suivi
def relaunch(app, message=''):
    """Relance : une fois par 7 jours, sur une candidature Kenno en attente de réponse."""
    if app.kind != Application.Kind.INTERNAL or app.status not in (
            Application.Status.SENT, Application.Status.VIEWED, Application.Status.IN_REVIEW):
        raise Conflict('Cette candidature ne peut pas être relancée.')
    last = app.last_relaunch_at or app.submitted_at
    if last and timezone.now() - last < RELAUNCH_DELAY:
        next_at = timezone.localtime(last + RELAUNCH_DELAY).strftime('%d/%m/%Y')
        raise Conflict(f'Vous pourrez relancer à partir du {next_at}.')
    text = message.strip() or (f'Bonjour, je me permets de revenir vers vous au sujet de ma candidature au poste '
                               f'« {app.job.title} ». Je reste très intéressé(e) et disponible pour échanger.')
    with transaction.atomic():
        app.last_relaunch_at = timezone.now()
        app.save(update_fields=['last_relaunch_at', 'updated_at'])
        event(app, 'relaunched', 'Relance envoyée', actor=app.candidate)
        messaging.post(messaging.conversation_for_application(app), Side.CANDIDATE, text, author=app.candidate,
                       notify_other=False)
        for member in messaging.team_of(app.company):
            notify(member, 'application', 'Relance d’un candidat', f'{app.candidate.full_name} — {app.job.title}',
                   target='application', target_id=app.pk,
                   email=('application_relaunch', f'Relance : {app.job.title}', {
                       'candidate_name': app.candidate.full_name, 'job_title': app.job.title, 'message': text,
                       'recruiter_name': member.first_name,
                       'ats_url': _front(f'/recruteur/candidatures/{app.pk}')}))
    return app


def withdraw(app, reason):
    if not app.is_open:
        raise Conflict('Cette candidature est déjà close.')
    with transaction.atomic():
        app.status, app.withdrawn_at, app.withdraw_reason = Application.Status.WITHDRAWN, timezone.now(), reason
        app.save(update_fields=['status', 'withdrawn_at', 'withdraw_reason', 'updated_at'])
        event(app, 'withdrawn', 'Candidature retirée', actor=app.candidate, data={'reason': reason})
        # Entretiens à venir annulés, offre en attente retirée : l'autre côté est prévenu.
        for interview in app.interviews.filter(starts_at__gt=timezone.now()).exclude(status='cancelled'):
            interview.status, interview.cancelled_by = 'cancelled', 'candidate'
            interview.cancel_reason = 'Candidature retirée'
            interview.save(update_fields=['status', 'cancelled_by', 'cancel_reason', 'updated_at'])
        if app.kind == Application.Kind.INTERNAL and app.company_id:
            for member in messaging.team_of(app.company):
                notify(member, 'application', 'Candidature retirée',
                       f'{app.candidate.full_name} — {app.job.title}', target='application', target_id=app.pk,
                       email=('application_withdraw', f'Candidature retirée : {app.job.title}', {
                           'candidate_name': app.candidate.full_name, 'job_title': app.job.title,
                           'reason': reason, 'recruiter_name': member.first_name,
                           'ats_url': _front(f'/recruteur/candidatures/{app.pk}')}))
    return app


def duplicate_to_draft(app, job):
    """Réutilise le CV et la lettre d'une candidature pour une autre offre (brouillon prérempli)."""
    from kenno.candidates.models import CV
    draft = get_draft(app.candidate, job)
    main_cv = CV.objects.filter(profile__user=app.candidate, is_main=True).first()
    draft.cv = draft.cv or main_cv
    draft.letter_text = draft.letter_text or app.letter_text
    draft.share_profile = app.share_profile
    draft.save()
    return draft


# ------------------------------------------------------------------ pipeline (partagé avec le recruteur)
def set_stage(app, stage, *, actor=None, reason=''):
    """Change l'étape du pipeline ; le statut côté candidat suit, il est notifié des étapes qui le concernent."""
    if app.status == Application.Status.WITHDRAWN:
        raise PermissionDenied('Le candidat a retiré sa candidature.')
    previous = app.stage
    app.stage, app.stage_changed_at = stage, timezone.now()
    app.status = STATUS_FOR_STAGE[stage]
    if stage in STAGE_ORDER and STAGE_ORDER.index(stage) > STAGE_ORDER.index(app.furthest_stage) \
            if app.furthest_stage in STAGE_ORDER else True:
        app.furthest_stage = stage
    if stage == Stage.HIRED:
        app.hired_at = timezone.now()
    if stage == Stage.REJECTED:
        app.rejected_at, app.rejection_reason = timezone.now(), reason
    app.save()
    event(app, 'stage_changed', f'Étape : {Stage(stage).label}', actor=actor,
          visibility=ApplicationEvent.Visibility.RECRUITER, data={'from': previous, 'to': stage})
    candidate_label = Application.Status(app.status).label
    event(app, 'status_changed', candidate_label, actor=actor, visibility=ApplicationEvent.Visibility.CANDIDATE)
    if stage == Stage.REJECTED:
        notify(app.candidate, 'application', 'Candidature non retenue', f'{app.job.title} · {app.company.name}',
               target='application', target_id=app.pk,
               email=('application_rejected', f'Votre candidature : {app.job.title}', {
                   'job_title': app.job.title, 'company_name': app.company.name, 'feedback': reason,
                   'recommendations_url': _front('/accueil')}))
    elif stage != Stage.NEW:
        notify(app.candidate, 'application', candidate_label, f'{app.job.title} · {app.company.name}',
               target='application', target_id=app.pk)
    return app


def mark_viewed(app, actor):
    """Première ouverture par l'équipe : « Vue » côté candidat."""
    if app.viewed_at or app.status != Application.Status.SENT:
        return False
    app.viewed_at, app.status = timezone.now(), Application.Status.VIEWED
    app.save(update_fields=['viewed_at', 'status', 'updated_at'])
    event(app, 'viewed', 'Candidature consultée', actor=actor)
    notify(app.candidate, 'application', 'Candidature consultée', f'{app.company.name} a consulté votre candidature',
           target='application', target_id=app.pk)
    return True
