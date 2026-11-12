"""
Pastilles de l'app (onglets, cloche) : chaque domaine déclare son compteur, calculé à la demande.

    @badge('messages')
    def unread_messages(user): ...

Un compteur en erreur vaut 0 et n'empêche pas les autres (un module en panne ne casse pas l'app).
"""
import logging

logger = logging.getLogger('kenno.badges')
REGISTRY = {}


def badge(name):
    def deco(fn):
        REGISTRY[name] = fn
        return fn
    return deco


def badges_for(user):
    out = {}
    for name, fn in REGISTRY.items():
        try:
            out[name] = int(fn(user))
        except Exception:
            logger.exception('Compteur %s en erreur', name)
            out[name] = 0
    return out


@badge('notifications')
def unread_notifications(user):
    from .models import Notification
    return Notification.objects.filter(user=user, read_at__isnull=True).count()
