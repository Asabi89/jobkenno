"""
Celery : workers séparés par file pour qu'une panne reste isolée.

    mail     e-mails et notifications push (rapides, prioritaires)
    sync     synchronisation des fournisseurs d'offres (longues, appels externes)
    ai       DeepSeek et extraction de CV (lentes, quota)
    default  alertes, exports RGPD, agrégats, tout le reste

Chaque file a son propre conteneur (`worker-mail`, `worker-sync`, `worker-ai`, `worker-default`).
"""
import os

from celery import Celery

from config.env import load_env

load_env()
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings.dev')

app = Celery('kenno')
app.config_from_object('django.conf:settings', namespace='CELERY')
app.autodiscover_tasks()
