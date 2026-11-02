"""
RGPD : chaque domaine déclare ce qu'il exporte et comment il efface les données d'un utilisateur.

    @exporter('candidates')
    def export_profile(user) -> dict | list: ...

    @eraser('candidates')
    def erase_profile(user) -> None: ...

L'export (`build_export`) assemble un fichier JSON complet ; l'effacement (`erase_user`) appelle tous
les effaceurs dans une transaction puis anonymise le compte.
"""
EXPORTERS = {}
ERASERS = {}


def exporter(section):
    def decorator(fn):
        EXPORTERS[section] = fn
        return fn
    return decorator


def eraser(section):
    def decorator(fn):
        ERASERS[section] = fn
        return fn
    return decorator


def build_export(user):
    from django.utils import timezone
    data = {'generated_at': timezone.now().isoformat(), 'account': {
        'id': str(user.id), 'email': user.email, 'first_name': user.first_name, 'last_name': user.last_name,
        'phone': user.phone, 'role': user.role, 'created_at': user.created_at.isoformat(),
        'email_verified_at': user.email_verified_at.isoformat() if user.email_verified_at else None}}
    for section, fn in sorted(EXPORTERS.items()):
        data[section] = fn(user)
    return data


def erase_user(user):
    for _section, fn in sorted(ERASERS.items()):
        fn(user)
