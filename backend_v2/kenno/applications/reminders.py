"""Rappel d'entretien : candidat (in-app, push, e-mail selon ses réglages) et évaluateurs de l'entreprise."""
from django.conf import settings
from django.db import transaction
from django.utils import timezone

from kenno.notifications.services import notify


def remind(interview):
    app = interview.application
    start = timezone.localtime(interview.starts_at)
    when = start.strftime('%d/%m à %H:%M')
    with transaction.atomic():
        # Verrou : un rappel n'est envoyé qu'une fois même si deux workers passent en même temps.
        locked = type(interview).objects.select_for_update().filter(pk=interview.pk,
                                                                     reminder_sent_at__isnull=True).first()
        if locked is None:
            return False
        locked.reminder_sent_at = timezone.now()
        locked.save(update_fields=['reminder_sent_at', 'updated_at'])
        lead = interview.interviewers.first()
        notify(app.candidate, 'interview', 'Entretien demain', f'{app.job.title} · {app.company.name} — {when}',
               target='interview', target_id=interview.pk,
               email=('interview_reminder', f'Rappel : entretien {app.company.name} le {when}', {
                   'company_name': app.company.name, 'job_title': app.job.title,
                   'interview_date': start.strftime('%d/%m/%Y'), 'interview_time': start.strftime('%H:%M'),
                   'interviewer_name': lead.full_name if lead else '', 'timeframe': 'demain',
                   'meeting_url': interview.video_url or f"{settings.FRONTEND_URL.rstrip('/')}/entretiens"}))
        people = {u.pk: u for u in interview.interviewers.all()}
        if interview.scheduled_by_id:
            people.setdefault(interview.scheduled_by_id, interview.scheduled_by)
        for member in people.values():
            notify(member, 'interview', 'Entretien demain', f'{app.candidate.full_name} — {when}',
                   target='interview', target_id=interview.pk)
    return True
