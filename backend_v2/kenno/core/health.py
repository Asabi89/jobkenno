"""
Santé de la plateforme, composant par composant. Chaque contrôle est isolé (un composant en panne n'empêche pas
de rapporter les autres) et borné dans le temps.
"""
import time

from django.core.cache import cache
from django.db import connection
from django.utils import timezone


def _timed(fn):
    start = time.monotonic()
    try:
        detail = fn() or {}
        status = detail.pop('status', 'ok')
    except Exception as exc:
        status, detail = 'down', {'error': exc.__class__.__name__}
    return {'status': status, 'latency_ms': round((time.monotonic() - start) * 1000), **detail}


def check_database():
    with connection.cursor() as cur:
        cur.execute('SELECT 1')
    return {}


def check_cache():
    key = 'health:ping'
    cache.set(key, 'pong', 5)
    if cache.get(key) != 'pong':
        return {'status': 'degraded'}
    return {}


EXPECTED_QUEUES = ('mail', 'sync', 'ai', 'default')


def check_workers():
    """Chaque file doit avoir au moins un worker vivant ; sinon « dégradé » avec les files orphelines."""
    from config.celery import app
    replies = app.control.ping(timeout=1.0) or []
    workers = sorted(name for reply in replies for name in reply)
    alive = {w.split('@', 1)[0] for w in workers}
    missing = [q for q in EXPECTED_QUEUES if q not in alive]
    status = 'down' if not workers else ('degraded' if missing else 'ok')
    return {'status': status, 'workers': workers, 'missing_queues': missing}


def check_outbox():
    from .models import OutboxTask
    stuck = OutboxTask.objects.filter(status=OutboxTask.Status.PENDING,
                                      created_at__lt=timezone.now() - timezone.timedelta(minutes=5)).count()
    failed = OutboxTask.objects.filter(status=OutboxTask.Status.FAILED).count()
    return {'status': 'ok' if not (stuck or failed) else 'degraded', 'stuck': stuck, 'failed': failed}


def report(include_workers=True):
    from .resilience import REGISTRY
    components = {'database': _timed(check_database), 'redis': _timed(check_cache),
                  'outbox': _timed(check_outbox)}
    if include_workers:
        components['workers'] = _timed(check_workers)
    services = {name: b.snapshot() for name, b in REGISTRY.items()}
    worst = 'ok'
    for c in components.values():
        if c['status'] == 'down' and worst != 'down':
            worst = 'down' if c is components['database'] else 'degraded'
        elif c['status'] == 'degraded' and worst == 'ok':
            worst = 'degraded'
    if any(s['state'] != 'closed' for s in services.values()) and worst == 'ok':
        worst = 'degraded'
    return {'status': worst, 'components': components, 'external_services': services,
            'checked_at': timezone.now().isoformat()}
