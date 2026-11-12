"""
Règles de la messagerie, communes aux deux côtés.

Envoyer un message : enregistré, aperçu et date de la conversation mis à jour, l'auteur est marqué « lu », la
conversation ressort des archives de l'autre côté, évènement temps réel aux deux côtés, notification à l'autre
côté (sauf sourdine). L'e-mail « message non lu » part seulement si le message est toujours non lu 15 minutes
plus tard (pas un e-mail par message).
"""
from datetime import timedelta

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied

from kenno.core import realtime
from kenno.core.queue import enqueue

from .models import Conversation, Message, Side

UNREAD_EMAIL_DELAY = timedelta(minutes=15)
NOTIFIED_TEAM_ROLES = ('owner', 'admin', 'recruiter', 'hiring_manager')
ALL_TEAM_ROLES = NOTIFIED_TEAM_ROLES + ('interviewer', 'viewer')


def team_of(company, roles=NOTIFIED_TEAM_ROLES):
    from kenno.accounts.models import User
    return list(User.objects.filter(memberships__company=company, memberships__status='active',
                                    memberships__role__in=roles, status='active'))


def conversation_for_application(application):
    conv = Conversation.objects.filter(application=application).first()
    if conv is None:
        conv = Conversation.objects.create(company=application.company, candidate=application.candidate,
                                           application=application, job=application.job)
    return conv


def payload(message):
    return {'id': str(message.pk), 'conversation': str(message.conversation_id), 'side': message.side,
            'kind': message.kind, 'body': message.body, 'data': message.data,
            'has_attachment': bool(message.attachment_id), 'created_at': message.created_at.isoformat()}


@transaction.atomic
def post(conversation, side, body='', *, author=None, kind=Message.Kind.TEXT, attachment=None, data=None,
         notify_other=True):
    if conversation.closed and side != Side.SYSTEM:
        raise PermissionDenied('Cette conversation est fermée.')
    message = Message.objects.create(conversation=conversation, author=author, side=side, kind=kind,
                                     body=body.strip(), attachment=attachment, data=data or {})
    now = message.created_at
    conversation.last_message_at = now
    preview = message.body or ('📎 Pièce jointe' if attachment else '')
    conversation.last_message_preview = preview[:200]
    if side == Side.CANDIDATE:
        conversation.candidate_read_at, conversation.recruiter_archived = now, False
    elif side == Side.RECRUITER:
        conversation.recruiter_read_at, conversation.candidate_archived = now, False
    conversation.save()
    event = payload(message)
    realtime.push(conversation.candidate_id, 'message.created', event)
    for member in team_of(conversation.company, roles=ALL_TEAM_ROLES):
        realtime.push(member.pk, 'message.created', event)
    if notify_other and side != Side.SYSTEM:
        _notify_other_side(conversation, message)
    return message


def _notify_other_side(conversation, message):
    from kenno.notifications.services import notify
    company = conversation.company
    text = message.body[:140] or 'Pièce jointe'
    if message.side == Side.RECRUITER:
        if not conversation.candidate_muted:
            notify(conversation.candidate, 'message', company.name, text, target='conversation',
                   target_id=conversation.pk)
            enqueue('kenno.messaging.tasks.email_if_unread', queue='mail', eta=timezone.now() + UNREAD_EMAIL_DELAY,
                    message_id=str(message.pk))
    else:
        if not conversation.recruiter_muted:
            name = conversation.candidate.full_name or 'Un candidat'
            for member in team_of(company):
                notify(member, 'message', name, text, target='conversation', target_id=conversation.pk)


def email_if_unread(message_id):
    """Appelée 15 min après un message du recruteur : e-mail seulement s'il n'a toujours pas été lu."""
    from kenno.notifications.services import _settings
    message = Message.objects.select_related('conversation__candidate', 'conversation__company').filter(
        pk=message_id).first()
    if message is None:
        return False
    conv = message.conversation
    if conv.candidate_read_at and conv.candidate_read_at >= message.created_at:
        return False
    user = conv.candidate
    if not user.is_active or not _settings(user).wants('message', 'email'):
        return False
    from django.conf import settings

    from kenno.core import mail
    mail.send('unread_message', user.email, f'Nouveau message de {conv.company.name}', {
        'user_name': user.first_name, 'sender_company': conv.company.name,
        'sender_name': message.author.full_name if message.author_id else conv.company.name,
        'message_preview': message.body[:300],
        'conversation_url': f"{settings.FRONTEND_URL.rstrip('/')}/messages/{conv.pk}"})
    return True


def mark_read(conversation, side):
    now = timezone.now()
    field = 'candidate_read_at' if side == Side.CANDIDATE else 'recruiter_read_at'
    setattr(conversation, field, now)
    conversation.save(update_fields=[field, 'updated_at'])
    if side == Side.CANDIDATE:
        from kenno.notifications.services import push_badges
        push_badges(conversation.candidate)


def is_unread_for(conversation, side):
    if conversation.last_message_at is None:
        return False
    read = conversation.candidate_read_at if side == Side.CANDIDATE else conversation.recruiter_read_at
    return read is None or read < conversation.last_message_at


def unread_count_candidate(user):
    from django.db.models import F, Q
    return (Conversation.objects.filter(candidate=user, candidate_archived=False, last_message_at__isnull=False)
            .filter(Q(candidate_read_at__isnull=True) | Q(candidate_read_at__lt=F('last_message_at'))).count())
