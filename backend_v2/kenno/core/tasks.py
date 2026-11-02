"""Tâches du socle : envoi d'e-mails (file `mail`) et relais de la boîte d'envoi."""
import logging
import smtplib
import socket
from datetime import timedelta

from celery import shared_task
from django.conf import settings
from django.core.mail import EmailMultiAlternatives
from django.template.loader import render_to_string
from django.utils import timezone
from django.utils.html import strip_tags

logger = logging.getLogger('kenno.tasks')


def _plain_text(html):
    """Version texte propre : retire d'abord <style>/<script> (sinon leur contenu CSS pollue le texte)."""
    import re
    cleaned = re.sub(r'<(style|script)[^>]*>.*?</\1>', '', html, flags=re.DOTALL | re.IGNORECASE)
    cleaned = re.sub(r'<!--.*?-->', '', cleaned, flags=re.DOTALL)
    return re.sub(r'\n\s*\n\s*\n+', '\n\n', strip_tags(cleaned)).strip()


@shared_task(bind=True, autoretry_for=(smtplib.SMTPException, socket.error, TimeoutError),
             retry_backoff=30, retry_backoff_max=1800, retry_jitter=True, max_retries=8)
def send_mail(self, template, to, subject, context=None, text=''):
    """E-mail transactionnel rendu depuis `templates/emails/<template>.html`, réessayé si le SMTP échoue."""
    ctx = {'site_url': settings.FRONTEND_URL, 'support_email': settings.SUPPORT_EMAIL, **(context or {})}
    html = render_to_string(f'emails/{template}.html', ctx)
    msg = BrandedEmail(subject=subject, body=text or _plain_text(html),
                       from_email=settings.DEFAULT_FROM_EMAIL, to=to,
                       reply_to=[settings.SUPPORT_EMAIL] if settings.SUPPORT_EMAIL else None)
    msg.attach_alternative(html, 'text/html')
    msg.send(fail_silently=False)


# Logo officiel (le même que l'app mobile, rendu en PNG depuis mobile/assets/brand/kenno-logo.svg), joint à
# l'e-mail et appelé par `cid:` : affiché par tous les clients mail, sans dépendre d'une adresse du serveur.
BRAND_IMAGES = {'kenno-logo': 'brand/email/kenno-logo.png', 'kenno-logo-on-dark': 'brand/email/kenno-logo-on-dark.png'}


class BrandedEmail(EmailMultiAlternatives):
    """La partie HTML devient multipart/related avec les logos joints, appelés par `cid:` dans le gabarit."""

    def message(self, **kwargs):
        import re

        from django.contrib.staticfiles import finders
        msg = super().message(**kwargs)
        html_part = next((p for p in msg.walk() if p.get_content_type() == 'text/html'), None)
        if html_part is None:
            return msg
        html = html_part.get_content()

        # Logos (cid fixes) + icônes de marque (cid:icon-<nom> → static/brand/email/icons/<nom>.png),
        # jointes en images inline pour s'afficher dans tous les clients (le SVG est supprimé par Gmail).
        images = dict(BRAND_IMAGES)
        for name in set(re.findall(r'cid:icon-([a-z0-9-]+)"', html)):
            images[f'icon-{name}'] = f'brand/email/icons/{name}.png'

        for cid, static_path in images.items():
            if f'cid:{cid}"' not in html:
                continue
            path = finders.find(static_path)
            if not path:
                logger.error('Image de marque introuvable : %s', static_path)
                continue
            with open(path, 'rb') as fh:
                html_part.add_related(fh.read(), 'image', 'png', cid=f'<{cid}>', disposition='inline',
                                      filename=f'{cid}.png')
        return msg


@shared_task(ignore_result=True)
def relay_outbox():
    """Filet de secours de la boîte d'envoi (Celery Beat, toutes les 30 s) : republie les tâches restées
    à PENDING — Redis injoignable au moment du commit, ou publication échouée. Idempotent : `publish`
    ne retouche qu'aux tâches encore PENDING, donc une tâche déjà envoyée n'est jamais republiée."""
    from django.db.models import Q

    from .models import OutboxTask
    from .queue import publish

    due = Q(eta__isnull=True) | Q(eta__lte=timezone.now())
    pks = list(OutboxTask.objects.filter(status=OutboxTask.Status.PENDING).filter(due)
               .order_by('created_at').values_list('pk', flat=True)[:500])
    relayed = sum(1 for pk in pks if publish(pk))
    if relayed:
        logger.info('relay_outbox : %s tâche(s) republiée(s).', relayed)
    return relayed


@shared_task(ignore_result=True)
def purge_outbox():
    """Purge les tâches publiées depuis plus de 7 jours : la boîte d'envoi est un tampon, pas un historique
    (les tâches PENDING et FAILED sont conservées pour le relais et le diagnostic)."""
    from .models import OutboxTask

    cutoff = timezone.now() - timedelta(days=7)
    deleted, _ = OutboxTask.objects.filter(status=OutboxTask.Status.SENT, sent_at__lt=cutoff).delete()
    if deleted:
        logger.info('purge_outbox : %s tâche(s) purgée(s).', deleted)
    return deleted
