"""
Envoi de tâches Celery sans perte :

    enqueue('kenno.core.tasks.send_mail', template=..., to=[...])
    enqueue('kenno.accounts.tasks.erase_account', user_id=..., eta=dans_30_jours)

1. la tâche est écrite dans `OutboxTask` dans la transaction courante (annulée avec elle si l'action échoue) ;
2. après commit, elle est publiée vers Redis ;
3. si Redis est indisponible, les tâches immédiates (`eta is None`) sont exécutées directement en arrière-plan pour que les e-mails partent sans bloquer l'utilisateur.
"""
import logging
import threading

from django.conf import settings
from django.db import close_old_connections, transaction
from django.utils import timezone

logger = logging.getLogger('kenno.queue')


def enqueue(task_name, *, eta=None, queue=None, **kwargs):
    from .models import OutboxTask
    if getattr(settings, 'CELERY_TASK_ALWAYS_EAGER', False):
        # Tests : exécution directe après commit, sans Redis.
        transaction.on_commit(lambda: _run_eager(task_name, kwargs))
        return None
    entry = OutboxTask.objects.create(task=task_name, kwargs=kwargs, queue=queue or '', eta=eta)
    transaction.on_commit(lambda: publish(entry.pk))
    return entry


def _celery():
    from config.celery import app
    return app


def _run_eager(task_name, kwargs):
    app = _celery()
    app.loader.import_default_modules()
    app.tasks[task_name].apply(kwargs=kwargs).get()


def _run_direct_in_thread(entry_id):
    """Exécute la tâche en thread local lorsque Redis/Celery n'est pas lancé en développement."""
    def _worker():
        close_old_connections()
        from .models import OutboxTask
        entry = OutboxTask.objects.filter(pk=entry_id).first()
        if entry is None:
            return
        try:
            _run_eager(entry.task, entry.kwargs)
            entry.status, entry.sent_at, entry.last_error = OutboxTask.Status.SENT, timezone.now(), ''
            entry.save(update_fields=['status', 'sent_at', 'last_error', 'updated_at'])
            logger.info('Tâche %s exécutée directement (fallback sans Redis).', entry.task)
        except Exception as exc:
            entry.attempts += 1
            entry.last_error = f'{exc.__class__.__name__}: {exc}'[:2000]
            if entry.attempts >= 200:
                entry.status = OutboxTask.Status.FAILED
            entry.save(update_fields=['attempts', 'last_error', 'status', 'updated_at'])
            logger.exception('Échec exécution directe de %s : %s', entry.task, exc)
        finally:
            close_old_connections()

    threading.Thread(target=_worker, daemon=True).start()


def publish(entry_id):
    """Publie une tâche de la boîte d'envoi. Si Redis est injoignable et que la tâche est immédiate, l'exécute en thread."""
    from .models import OutboxTask
    entry = OutboxTask.objects.filter(pk=entry_id, status=OutboxTask.Status.PENDING).first()
    if entry is None:
        return False
    options = {'kwargs': entry.kwargs, 'task_id': str(entry.pk)}
    if entry.queue:
        options['queue'] = entry.queue
    if entry.eta:
        options['eta'] = entry.eta
    try:
        # Vérification rapide si Redis est joignable avant d'attendre les retries Kombu
        import redis
        r = redis.from_url(settings.CELERY_BROKER_URL, socket_connect_timeout=0.3, socket_timeout=0.3)
        r.ping()
        _celery().send_task(entry.task, **options)
    except Exception as exc:   # Redis injoignable
        if not entry.eta:
            _run_direct_in_thread(entry.pk)
            return True
        entry.attempts += 1
        entry.last_error = f'{exc.__class__.__name__}: {exc}'[:2000]
        if entry.attempts >= 200:
            entry.status = OutboxTask.Status.FAILED
        entry.save(update_fields=['attempts', 'last_error', 'status', 'updated_at'])
        logger.warning('Publication différée de %s : %s', entry.task, exc)
        return False
    entry.status, entry.sent_at = OutboxTask.Status.SENT, timezone.now()
    entry.save(update_fields=['status', 'sent_at', 'updated_at'])
    return True
