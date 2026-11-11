"""Tâches des candidatures (file `default`) : rappels d'entretien."""
import logging
from datetime import timedelta

from celery import shared_task
from django.utils import timezone

logger = logging.getLogger('kenno.applications.tasks')

REMINDER_BEFORE = timedelta(hours=24)


@shared_task
def send_interview_reminders():
    """Toutes les 15 min : rappel la veille (24 h avant) au candidat et aux évaluateurs, une seule fois."""
    from .models import Interview
    from .reminders import remind
    now = timezone.now()
    due = (Interview.objects.filter(status__in=['scheduled', 'confirmed'], reminder_sent_at__isnull=True,
                                    starts_at__gt=now, starts_at__lte=now + REMINDER_BEFORE,
                                    application__status__in=['interview', 'in_review', 'viewed', 'sent', 'offer'],
                                    application__company__ats_settings__interview_reminders_enabled=True)
           .select_related('application__candidate', 'application__job', 'application__company'))
    sent = 0
    for interview in due:
        try:
            remind(interview)
            sent += 1
        except Exception:
            logger.exception('Rappel de l’entretien %s en échec', interview.pk)
    return sent
