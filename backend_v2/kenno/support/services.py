"""Tickets de contact et documents légaux en vigueur."""
import secrets

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from kenno.core import mail

from .models import LegalDocument, SupportTicket, TicketMessage

FALLBACK_VERSION = '1.0'


def current_document(slug):
    return (LegalDocument.objects.filter(slug=slug, published_at__isnull=False, published_at__lte=timezone.now())
            .order_by('-published_at').first())


def current_version(slug):
    doc = current_document(slug)
    return doc.version if doc else FALLBACK_VERSION


def _reference():
    while True:
        ref = 'K-' + secrets.token_hex(4).upper()
        if not SupportTicket.objects.filter(reference=ref).exists():
            return ref


@transaction.atomic
def open_ticket(*, name, email, topic, message, subject='', user=None):
    ticket = SupportTicket.objects.create(reference=_reference(), user=user, name=name.strip(),
                                          email=email.strip().lower(), topic=topic, subject=subject.strip())
    TicketMessage.objects.create(ticket=ticket, author=user, body=message.strip())
    label = SupportTicket.Topic(topic).label
    front = settings.FRONTEND_URL.rstrip('/')
    mail.send('support_team_alert', settings.SUPPORT_EMAIL, f'[{ticket.reference}] {label} — {ticket.name}', {
        'ticket_id': ticket.reference, 'topic': label, 'sender_name': ticket.name, 'sender_email': ticket.email,
        'user_role': user.get_role_display() if user else 'Visiteur', 'message_body': message.strip(),
        'admin_ticket_url': f'{front}/admin/support/{ticket.pk}'})
    mail.send('support_contact', ticket.email, f'Nous avons bien reçu votre message ({ticket.reference})', {
        'user_name': ticket.name.split(' ')[0], 'topic': label, 'message_excerpt': message.strip()[:300],
        'help_center_url': f'{front}/faq'})
    return ticket
