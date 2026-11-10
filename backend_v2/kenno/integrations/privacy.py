"""RGPD : comptes connectés (jetons révoqués chez le fournisseur puis effacés)."""
from kenno.core.privacy import eraser, exporter

from .models import ConnectedAccount


@exporter('connected_accounts')
def export_accounts(user):
    return [{'provider': a.provider, 'email': a.email, 'connected_at': a.created_at,
             'last_sync_at': a.last_sync_at,
             'imported_emails': [{'from': e.sender, 'subject': e.subject, 'at': e.received_at}
                                 for e in a.emails.all()]}
            for a in ConnectedAccount.objects.filter(user=user)]


@eraser('connected_accounts')
def erase_accounts(user):
    from .services import disconnect
    for account in ConnectedAccount.objects.filter(user=user):
        try:
            disconnect(account)
        except Exception:      # fournisseur injoignable : l'effacement local reste garanti
            account.delete()
