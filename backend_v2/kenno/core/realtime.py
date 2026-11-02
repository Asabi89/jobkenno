"""
Temps réel : chaque utilisateur connecté a un canal `user.<id>` ; le serveur y pousse les évènements
(nouveau message, notification, changement d'étape, badges…).

    push(user_id, 'message.created', {...})

L'envoi part après commit et n'échoue jamais l'action : si Redis / Channels est indisponible, l'évènement est
simplement perdu pour le temps réel (l'app le retrouve au rafraîchissement suivant, la donnée est en base).
"""
import logging

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from django.db import transaction

logger = logging.getLogger('kenno.realtime')


def group_for(user_id):
    return f'user.{user_id}'


def _send(user_id, event, data):
    try:
        layer = get_channel_layer()
        if layer is None:
            return
        async_to_sync(layer.group_send)(group_for(user_id), {'type': 'push.event', 'event': event, 'data': data})
    except Exception as exc:   # le temps réel ne doit jamais casser une action
        logger.warning('Évènement temps réel %s non poussé : %s', event, exc)


def push(user_id, event, data=None):
    transaction.on_commit(lambda: _send(str(user_id), event, data or {}))
