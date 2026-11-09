"""Tâches du domaine offres : synchros (file `sync`, isolées par fournisseur), expiration."""
import logging

from celery import shared_task
from django.utils import timezone

logger = logging.getLogger('kenno.jobs.tasks')


@shared_task(soft_time_limit=900, time_limit=1000)
def sync_provider(provider_code, board_id=None):
    """Synchronise un fournisseur (ou une page carrière). Une panne reste confinée à ce fournisseur."""
    from .ingest import sync
    run = sync(provider_code, board_id)
    return {'provider': provider_code, 'status': run.status, 'created': run.created, 'updated': run.updated,
            'duplicates': run.duplicates, 'expired': run.expired, 'error': run.error[:200]}


@shared_task
def sync_due_providers():
    """Toutes les 15 min : lance la synchro des fournisseurs (et pages carrière) dont l'intervalle est écoulé."""
    from .models import Provider, ProviderBoard, SyncRun
    now, launched = timezone.now(), 0
    for provider in Provider.objects.filter(enabled=True):
        due = now - timezone.timedelta(minutes=provider.sync_interval_minutes)
        if provider.family == 'ats':
            for board in ProviderBoard.objects.filter(provider=provider, enabled=True):
                last = SyncRun.objects.filter(board=board).order_by('-created_at').first()
                if last is None or last.created_at < due:
                    sync_provider.apply_async(args=[provider.code, str(board.id)], queue='sync')
                    launched += 1
            continue
        last = SyncRun.objects.filter(provider=provider, board__isnull=True).order_by('-created_at').first()
        if last is None or last.created_at < due:
            sync_provider.apply_async(args=[provider.code], queue='sync')
            launched += 1
    return launched


@shared_task
def expire_jobs():
    """Quotidien : offres dont la date d'expiration est passée."""
    from .models import Job
    return Job.objects.filter(status=Job.Status.PUBLISHED, expires_at__lt=timezone.now()).update(
        status=Job.Status.EXPIRED)

