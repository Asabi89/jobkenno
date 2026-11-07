"""Tâches du domaine candidat."""
from celery import shared_task

from . import services


@shared_task(autoretry_for=(OSError,), retry_backoff=20, max_retries=3, soft_time_limit=240, time_limit=300)
def extract_cv(extraction_id):
    """File `ai` : lit le CV (texte / OCR / DeepSeek) et enregistre la proposition à relire."""
    services.run_extraction(extraction_id)
