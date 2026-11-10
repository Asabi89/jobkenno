"""Tâches du matching (file `default`) : alertes de recherches enregistrées."""
import logging

from celery import shared_task

logger = logging.getLogger('kenno.matching.tasks')


@shared_task
def run_job_alerts():
    """Toutes les 15 min : chaque alerte dont la fréquence est échue. Une alerte en erreur n'arrête pas les autres."""
    from . import services
    sent = failed = 0
    for alert in services.due_alerts():
        try:
            sent += bool(services.run_alert(alert))
        except Exception:
            failed += 1
            logger.exception('Alerte %s en échec', alert.pk)
    return {'sent': sent, 'failed': failed}
