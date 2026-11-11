"""
Entretiens et offres d'embauche — actions du candidat. Chaque action prévient l'équipe de l'entreprise et laisse
une trace dans la frise et dans le fil de la candidature.
"""
from datetime import timedelta, timezone as dt_timezone

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from kenno.core.api.errors import Conflict
from kenno.messaging import services as messaging
from kenno.messaging.models import Message, Side
from kenno.notifications.services import notify

from .models import Application, Interview, Offer, Stage
from .services import event, set_stage

UPCOMING = (Interview.Status.SCHEDULED, Interview.Status.CONFIRMED, Interview.Status.RESCHEDULE_REQUESTED)


def _when(interview):
    return timezone.localtime(interview.starts_at).strftime('%d/%m/%Y à %H:%M')


def _tell_team(interview, title, body):
    app = interview.application
    people = {m.pk: m for m in messaging.team_of(app.company)}
    for user in interview.interviewers.all():
        people[user.pk] = user
    if interview.scheduled_by_id:
        people[interview.scheduled_by_id] = interview.scheduled_by
    for member in people.values():
        notify(member, 'interview', title, body, target='interview', target_id=interview.pk)


def _calendar(interview):
    """Agenda connecté du candidat (Google / Outlook) mis à jour en arrière-plan."""
    from kenno.integrations.services import schedule_calendar_sync
    schedule_calendar_sync(interview)


def _check_upcoming(interview):
    if interview.status not in UPCOMING or interview.starts_at <= timezone.now():
        raise Conflict('Cet entretien n’est plus modifiable.')


def confirm(interview):
    _check_upcoming(interview)
    interview.status = Interview.Status.CONFIRMED
    interview.save(update_fields=['status', 'updated_at'])
    app = interview.application
    event(app, 'interview_confirmed', f'Entretien confirmé — {_when(interview)}', actor=app.candidate)
    _tell_team(interview, 'Entretien confirmé', f'{app.candidate.full_name} — {_when(interview)}')
    _calendar(interview)
    return interview


def cancel(interview, reason):
    _check_upcoming(interview)
    if not reason.strip():
        raise ValidationError({'reason': ['Indiquez le motif.']})
    with transaction.atomic():
        interview.status, interview.cancelled_by, interview.cancel_reason = (
            Interview.Status.CANCELLED, 'candidate', reason.strip())
        interview.save(update_fields=['status', 'cancelled_by', 'cancel_reason', 'updated_at'])
        app = interview.application
        event(app, 'interview_cancelled', f'Entretien du {_when(interview)} annulé', actor=app.candidate,
              data={'reason': reason})
        messaging.post(messaging.conversation_for_application(app), Side.CANDIDATE,
                       f'J’ai dû annuler l’entretien du {_when(interview)}. Motif : {reason.strip()}',
                       author=app.candidate, kind=Message.Kind.INTERVIEW, data={'interview_id': str(interview.pk)},
                       notify_other=False)
        _tell_team(interview, 'Entretien annulé par le candidat', f'{app.candidate.full_name} — {reason[:120]}')
        _calendar(interview)
    return interview


def request_reschedule(interview, note, slots):
    """Demande d'un autre créneau, avec les disponibilités proposées par le candidat."""
    _check_upcoming(interview)
    clean = []
    for slot in slots or []:
        try:
            start = timezone.datetime.fromisoformat(str(slot['start']))
            end = timezone.datetime.fromisoformat(str(slot['end']))
        except (KeyError, TypeError, ValueError):
            raise ValidationError({'slots': ['Créneaux attendus : [{"start": ISO 8601, "end": ISO 8601}].']})
        if timezone.is_naive(start):
            start, end = timezone.make_aware(start), timezone.make_aware(end)
        if end <= start or start <= timezone.now():
            raise ValidationError({'slots': ['Chaque créneau doit être futur et finir après son début.']})
        clean.append({'start': start.isoformat(), 'end': end.isoformat()})
    if not clean and not note.strip():
        raise ValidationError({'slots': ['Proposez au moins un créneau ou un message.']})
    with transaction.atomic():
        interview.status = Interview.Status.RESCHEDULE_REQUESTED
        interview.reschedule_note, interview.reschedule_slots = note.strip(), clean[:10]
        interview.save(update_fields=['status', 'reschedule_note', 'reschedule_slots', 'updated_at'])
        app = interview.application
        event(app, 'interview_reschedule_requested', 'Report d’entretien demandé', actor=app.candidate)
        text = 'Je souhaiterais déplacer notre entretien du ' + _when(interview) + '.'
        if note.strip():
            text += f'\n{note.strip()}'
        if clean:
            text += '\nMes disponibilités : ' + ' ; '.join(
                timezone.localtime(timezone.datetime.fromisoformat(s['start'])).strftime('%d/%m %H:%M') + '–' +
                timezone.localtime(timezone.datetime.fromisoformat(s['end'])).strftime('%H:%M') for s in clean)
        messaging.post(messaging.conversation_for_application(app), Side.CANDIDATE, text, author=app.candidate,
                       kind=Message.Kind.INTERVIEW, data={'interview_id': str(interview.pk)}, notify_other=False)
        _tell_team(interview, 'Demande de report d’entretien', f'{app.candidate.full_name} — {_when(interview)}')
    return interview


def ics(interview):
    """Fichier iCalendar (RFC 5545) pour ajouter l'entretien à son agenda."""
    app = interview.application

    def fmt(dt):
        return dt.astimezone(dt_timezone.utc).strftime('%Y%m%dT%H%M%SZ')

    def esc(text):
        return str(text).replace('\\', '\\\\').replace(';', '\\;').replace(',', '\\,').replace('\n', '\\n')
    end = interview.starts_at + timedelta(minutes=interview.duration_minutes)
    where = interview.video_url or interview.location or interview.phone
    status = 'CANCELLED' if interview.status == Interview.Status.CANCELLED else 'CONFIRMED'
    lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Kenno//Entretiens//FR', 'METHOD:PUBLISH',
             'BEGIN:VEVENT', f'UID:{interview.pk}@kenno', f'DTSTAMP:{fmt(timezone.now())}',
             f'DTSTART:{fmt(interview.starts_at)}', f'DTEND:{fmt(end)}',
             f'SUMMARY:{esc(f"Entretien — {app.job.title} ({app.company.name})")}',
             f'LOCATION:{esc(where)}', f'DESCRIPTION:{esc(interview.instructions or "")}',
             f'STATUS:{status}', 'END:VEVENT', 'END:VCALENDAR']
    return '\r\n'.join(lines) + '\r\n'


# ------------------------------------------------------------------ offres d'embauche
def respond_offer(offer, accept, note=''):
    if offer.status != Offer.Status.SENT:
        raise Conflict('Cette offre n’attend pas de réponse.')
    if offer.deadline and offer.deadline < timezone.localdate():
        offer.status = Offer.Status.EXPIRED
        offer.save(update_fields=['status', 'updated_at'])
        raise Conflict('Le délai de réponse est dépassé.')
    app = offer.application
    with transaction.atomic():
        offer.status = Offer.Status.ACCEPTED if accept else Offer.Status.DECLINED
        offer.responded_at, offer.response_note = timezone.now(), note.strip()
        offer.save(update_fields=['status', 'responded_at', 'response_note', 'updated_at'])
        label = 'Offre acceptée' if accept else 'Offre refusée'
        event(app, 'offer_accepted' if accept else 'offer_declined', label, actor=app.candidate,
              data={'offer_id': str(offer.pk), 'note': note.strip()})
        if accept:
            set_stage(app, Stage.HIRED, actor=app.candidate)
        messaging.post(messaging.conversation_for_application(app), Side.CANDIDATE,
                       f'{label}.' + (f'\n{note.strip()}' if note.strip() else ''), author=app.candidate,
                       kind=Message.Kind.OFFER, data={'offer_id': str(offer.pk)}, notify_other=False)
        for member in messaging.team_of(app.company):
            notify(member, 'offer', label, f'{app.candidate.full_name} — {offer.job_title}', target='application',
                   target_id=app.pk)
    return offer


def candidate_interviews(user):
    return (Interview.objects.filter(application__candidate=user)
            .exclude(application__status=Application.Status.WITHDRAWN, status=Interview.Status.CANCELLED)
            .select_related('application__job', 'application__company'))


def candidate_offers(user):
    return (Offer.objects.filter(application__candidate=user)
            .exclude(status__in=[Offer.Status.DRAFT, Offer.Status.PENDING_APPROVAL])
            .select_related('application__job', 'application__company', 'pdf'))



# ------------------------------------------------------------------ côté recruteur
def schedule(app, *, starts_at, duration_minutes=45, mode=Interview.Mode.VIDEO, location='', video_url='',
             phone='', instructions='', scheduled_by=None, title=''):
    """Planification d'un entretien par le recruteur : crée l'entretien, avance l'étape, notifie candidat et équipe."""
    with transaction.atomic():
        interview = Interview.objects.create(
            application=app, scheduled_by=scheduled_by, title=title[:160], starts_at=starts_at,
            duration_minutes=duration_minutes or 45, mode=mode, location=location[:255], video_url=video_url[:200],
            phone=phone[:30], instructions=instructions, status=Interview.Status.SCHEDULED)
        if app.stage in (Stage.NEW, Stage.SCREENING):
            set_stage(app, Stage.INTERVIEW, actor=scheduled_by)
        event(app, 'interview_scheduled', f'Entretien planifié — {_when(interview)}', actor=scheduled_by)
        loc = (location if mode == Interview.Mode.ONSITE
               else 'Visioconférence' if mode == Interview.Mode.VIDEO else 'Entretien téléphonique')
        notify(app.candidate, 'interview', 'Entretien planifié', f'{app.job.title} · {_when(interview)}',
               target='interview', target_id=interview.pk,
               email=('interview_invitation', f'Invitation à un entretien : {app.job.title}', {
                   'company_name': app.company.name, 'job_title': app.job.title,
                   'interview_date': timezone.localtime(interview.starts_at).strftime('%d/%m/%Y'),
                   'interview_time': timezone.localtime(interview.starts_at).strftime('%H:%M'),
                   'interviewer_name': scheduled_by.full_name if scheduled_by else app.company.name,
                   'interviewer_role': 'Recruteur', 'location_details': loc, 'meeting_url': video_url or ''}))
        _tell_team(interview, 'Entretien planifié', f'{app.candidate.full_name} — {_when(interview)}')
    _calendar(interview)
    return interview


def recruiter_cancel(interview, reason, by_user=None):
    """Annulation d'un entretien par le recruteur (le candidat est prévenu)."""
    if not reason.strip():
        raise ValidationError({'reason': ['Indiquez le motif.']})
    with transaction.atomic():
        interview.status, interview.cancelled_by, interview.cancel_reason = (
            Interview.Status.CANCELLED, 'recruiter', reason.strip()[:300])
        interview.save(update_fields=['status', 'cancelled_by', 'cancel_reason', 'updated_at'])
        app = interview.application
        event(app, 'interview_cancelled', f'Entretien du {_when(interview)} annulé', actor=by_user,
              data={'reason': reason})
        notify(app.candidate, 'interview', 'Entretien annulé', f'{app.job.title} · {_when(interview)}',
               target='interview', target_id=interview.pk,
               email=('interview_cancelled', f'Entretien annulé : {app.job.title}', {
                   'company_name': app.company.name, 'job_title': app.job.title,
                   'interview_date': timezone.localtime(interview.starts_at).strftime('%d/%m/%Y'),
                   'reason': reason.strip()}))
    return interview


# ------------------------------------------------------------------ propositions d'embauche (recruteur)
def create_offer(app, *, job_title='', contract_type='', salary=None, salary_period='year', start_date=None,
                 deadline=None, location='', conditions='', created_by=None, send=False):
    """Crée une proposition d'embauche (brouillon par défaut)."""
    offer = Offer.objects.create(
        application=app, created_by=created_by, job_title=(job_title or app.job.title)[:200],
        contract_type=contract_type or app.job.contract_type or 'cdi', salary=salary,
        salary_period=salary_period or 'year', start_date=start_date, deadline=deadline,
        location=location[:200], conditions=conditions, status=Offer.Status.DRAFT)
    if send:
        send_offer(offer, by_user=created_by)
    return offer


def send_offer(offer, by_user=None):
    """Transmet la proposition au candidat : avance l'étape, notifie le candidat et l'équipe."""
    app = offer.application
    with transaction.atomic():
        offer.status, offer.sent_at = Offer.Status.SENT, timezone.now()
        offer.save(update_fields=['status', 'sent_at', 'updated_at'])
        if app.stage in (Stage.NEW, Stage.SCREENING, Stage.INTERVIEW):
            set_stage(app, Stage.OFFER, actor=by_user)
        event(app, 'offer_sent', 'Proposition d’embauche envoyée', actor=by_user,
              data={'offer_id': str(offer.pk)})
        salary_txt = (f'{offer.salary:,}'.replace(',', ' ') + ' €') if offer.salary else 'À discuter'
        notify(app.candidate, 'offer', 'Proposition d’embauche', f'{offer.job_title} · {app.company.name}',
               target='application', target_id=app.pk,
               email=('formal_offer', f'Proposition d’embauche : {offer.job_title}', {
                   'company_name': app.company.name, 'job_title': offer.job_title,
                   'contract_type': offer.get_contract_type_display(), 'salary': salary_txt,
                   'start_date': offer.start_date.strftime('%d/%m/%Y') if offer.start_date else 'À convenir',
                   'deadline_date': offer.deadline.strftime('%d/%m/%Y') if offer.deadline else '',
                   'user_name': app.candidate.full_name or app.candidate.email,
                   'message': offer.conditions, 'offer_url': ''}))
        for member in messaging.team_of(app.company):
            notify(member, 'offer', 'Proposition envoyée', f'{app.candidate.full_name} — {offer.job_title}',
                   target='application', target_id=app.pk)
    return offer


def withdraw_offer(offer, by_user=None):
    """Retire une proposition non encore acceptée."""
    if offer.status in (Offer.Status.ACCEPTED, Offer.Status.DECLINED):
        raise Conflict('Cette proposition a déjà reçu une réponse.')
    offer.status = Offer.Status.WITHDRAWN
    offer.save(update_fields=['status', 'updated_at'])
    event(offer.application, 'offer_withdrawn', 'Proposition retirée', actor=by_user,
          data={'offer_id': str(offer.pk)})
    return offer
