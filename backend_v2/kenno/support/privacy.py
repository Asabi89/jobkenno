"""RGPD : demandes de contact (anonymisées à l'effacement : l'historique du support reste cohérent)."""
from kenno.core.privacy import eraser, exporter

from .models import SupportTicket

ERASED_BODY = '[contenu supprimé à la demande de l’utilisateur]'


@exporter('support_tickets')
def export_tickets(user):
    return [{'reference': t.reference, 'topic': t.topic, 'status': t.status, 'at': t.created_at,
             'messages': [{'from_staff': m.from_staff, 'body': m.body} for m in t.messages.all()]}
            for t in SupportTicket.objects.filter(user=user)]


@eraser('support_tickets')
def erase_tickets(user):
    for t in SupportTicket.objects.filter(user=user):
        t.messages.filter(from_staff=False).update(body=ERASED_BODY)
        t.user, t.name, t.email = None, 'Utilisateur supprimé', 'supprime@invalid.kenno'
        t.save(update_fields=['user', 'name', 'email', 'updated_at'])
