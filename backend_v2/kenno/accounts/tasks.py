"""Tâches des comptes (file `default`)."""
from celery import shared_task

from . import services


@shared_task(autoretry_for=(Exception,), retry_backoff=60, max_retries=5)
def build_export(user_id):
    """Assemble l'export RGPD complet et envoie le lien de téléchargement signé par e-mail."""
    services.build_export(user_id)


@shared_task
def erase_due_accounts():
    """Quotidien : efface définitivement les comptes dont le délai de rétractation est écoulé."""
    erased = 0
    for user_id in services.due_for_erasure().values_list('pk', flat=True):
        try:
            services.erase(user_id)
            erased += 1
        except Exception:   # un compte en erreur n'empêche pas les autres ; il sera repris demain
            import logging
            logging.getLogger('kenno.tasks').exception('Effacement du compte %s échoué', user_id)
    return erased
