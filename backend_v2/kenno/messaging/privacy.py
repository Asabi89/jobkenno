"""RGPD : conversations du candidat (supprimées avec leurs pièces jointes à l'effacement du compte)."""
from kenno.core.privacy import eraser, exporter

from .models import Conversation


@exporter('conversations')
def export_conversations(user):
    return [{'company': c.company.name, 'messages': [{'from': m.side, 'body': m.body, 'at': m.created_at}
                                                      for m in c.messages.all()]}
            for c in Conversation.objects.filter(candidate=user).select_related('company')]


@eraser('conversations')
def erase_conversations(user):
    for c in Conversation.objects.filter(candidate=user):
        for m in c.messages.exclude(attachment=None).select_related('attachment'):
            m.attachment.file.delete(save=False)
            m.attachment.delete()
        c.delete()
