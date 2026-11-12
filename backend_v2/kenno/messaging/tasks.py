"""Tâches de la messagerie (file `mail`)."""
from celery import shared_task


@shared_task
def email_if_unread(message_id):
    from .services import email_if_unread as run
    return run(message_id)
