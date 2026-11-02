"""E-mails transactionnels : envoyés par le worker `mail` après commit (jamais si l'action a échoué)."""
from .queue import enqueue


def send(template, to, subject, context=None, text=''):
    enqueue('kenno.core.tasks.send_mail', queue='mail', template=template,
            to=[to] if isinstance(to, str) else list(to), subject=subject, context=context or {}, text=text or '')
