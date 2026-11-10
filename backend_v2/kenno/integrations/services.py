"""
Connexion, déconnexion et synchronisation des comptes connectés.

Rattachement d'un e-mail à une candidature : par le domaine de l'expéditeur (domaine de l'entreprise inscrite,
de son site, ou du site de candidature d'une offre externe). Les messageries grand public et les ATS partagés
sont ignorés (on ne saurait pas de quelle entreprise vient le message). Un indice (entretien, refus, offre) est
proposé à partir de mots-clés ; le statut de la candidature n'est JAMAIS changé automatiquement.
"""
import logging
import re
from datetime import timedelta
from urllib.parse import urlparse

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from kenno.core.queue import enqueue

from . import providers
from .models import CalendarEvent, ConnectedAccount, ImportedEmail

logger = logging.getLogger('kenno.integrations')

PUBLIC_DOMAINS = {
    'gmail.com', 'googlemail.com', 'outlook.com', 'outlook.fr', 'hotmail.com', 'hotmail.fr', 'live.com', 'live.fr',
    'msn.com', 'yahoo.com', 'yahoo.fr', 'icloud.com', 'me.com', 'orange.fr', 'wanadoo.fr', 'free.fr', 'sfr.fr',
    'laposte.net', 'bbox.fr', 'proton.me', 'protonmail.com', 'gmx.fr', 'aol.com'}
SHARED_HOSTS = ('greenhouse.io', 'lever.co', 'ashbyhq.com', 'smartrecruiters.com', 'workable.com', 'recruitee.com',
                'teamtailor.com', 'welcometothejungle.com', 'indeed.com', 'linkedin.com', 'francetravail.fr',
                'jooble.org', 'adzuna.fr', 'remotive.com', 'remoteok.com', 'arbeitnow.com')
HINTS = [('rejection', r'malheureusement|pas (été )?retenue?|ne pas donner suite|pas pu donner suite|'
                       r'unfortunately|not (be )?moving forward'),
         ('offer', r'proposition d.embauche|promesse d.embauche|offre d.emploi ci-jointe|offer letter'),
         ('interview', r'entretien|interview|rendez-vous|visio|disponibilit')]
FIRST_SYNC_DAYS = 60


def _host(url):
    host = (urlparse(url or '').hostname or '').lower()
    return host[4:] if host.startswith('www.') else host


def application_domains(app):
    domains = set()
    company = app.company
    if company is not None:
        if company.email_domain:
            domains.add(company.email_domain.lower())
        if company.website:
            domains.add(_host(company.website))
    if app.kind == 'external':
        domains.add(_host(app.job.apply_url))
    return {d for d in domains if d and d not in PUBLIC_DOMAINS and not d.endswith(SHARED_HOSTS)}


def hint_for(text):
    plain = text.lower()
    for hint, pattern in HINTS:
        if re.search(pattern, plain):
            return hint
    return ''


# ------------------------------------------------------------------ connexion
def connect(user, provider, code, redirect_uri, code_verifier=''):
    if provider not in providers.CONFIG:
        raise ValidationError({'provider': ['Outil inconnu.']})
    payload = providers.exchange_code(provider, code, redirect_uri, code_verifier)
    with transaction.atomic():
        account, _ = ConnectedAccount.objects.get_or_create(user=user, provider=provider)
        providers.store_tokens(account, payload)
        account.status, account.last_error = ConnectedAccount.Status.ACTIVE, ''
        account.save()
    info = providers.identity(account)
    account.email = info.get('email', '')[:254]
    account.save(update_fields=['email', 'updated_at'])
    if provider == 'linkedin':
        import_linkedin_identity(user, info)
    else:
        enqueue('kenno.integrations.tasks.sync_account', queue='sync', account_id=str(account.pk))
    return account


def import_linkedin_identity(user, info):
    """Ce que LinkedIn fournit vraiment : nom et photo (complétés seulement s'ils sont vides)."""
    changed = []
    for field in ('first_name', 'last_name'):
        if info.get(field) and not getattr(user, field):
            setattr(user, field, info[field][:80])
            changed.append(field)
    if changed:
        user.save(update_fields=changed + ['updated_at'])
    if info.get('picture') and not getattr(user, 'avatar_id', None):
        enqueue('kenno.integrations.tasks.import_avatar', queue='sync', user_id=str(user.pk), url=info['picture'])


def disconnect(account):
    providers.revoke(account)
    account.delete()


# ------------------------------------------------------------------ e-mails
def sync_mail(account):
    from kenno.applications.models import Application, ApplicationEvent
    from kenno.notifications.services import notify
    if account.provider == 'linkedin' or not account.sync_mail:
        return 0
    apps = list(Application.objects.filter(candidate=account.user).exclude(status='withdrawn')
                .select_related('company', 'job'))
    by_domain = {}
    for app in apps:
        for domain in application_domains(app):
            by_domain.setdefault(domain, app)
    if not by_domain:
        account.last_sync_at = timezone.now()
        account.save(update_fields=['last_sync_at', 'updated_at'])
        return 0
    since = account.last_sync_at or timezone.now() - timedelta(days=FIRST_SYNC_DAYS)
    fetch = providers.gmail_messages if account.provider == 'gmail' else providers.outlook_messages
    created = 0
    for external_id, sender, subject, snippet, received in fetch(account, sorted(by_domain), since):
        address = (re.search(r'[\w.+-]+@([\w.-]+)', sender) or [None, ''])[1].lower()
        app = next((a for d, a in by_domain.items() if address == d or address.endswith('.' + d)), None)
        if app is None:
            continue
        hint = hint_for(f'{subject} {snippet}')
        email, new = ImportedEmail.objects.get_or_create(account=account, external_id=external_id[:255], defaults={
            'application': app, 'sender': sender[:255], 'subject': subject[:300], 'snippet': snippet[:2000],
            'received_at': received, 'hint': hint})
        if not new:
            continue
        created += 1
        ApplicationEvent.objects.create(application=app, kind='email_received',
                                        label=f'E-mail reçu : {subject[:150] or "(sans objet)"}',
                                        visibility=ApplicationEvent.Visibility.CANDIDATE,
                                        data={'email_id': str(email.pk), 'sender': sender[:255], 'hint': hint})
        notify(account.user, 'application', f'Réponse de {app.job.company_name}', subject[:140],
               target='application', target_id=app.pk, data={'hint': hint})
    account.last_sync_at, account.status, account.last_error = timezone.now(), ConnectedAccount.Status.ACTIVE, ''
    account.save(update_fields=['last_sync_at', 'status', 'last_error', 'updated_at'])
    return created


# ------------------------------------------------------------------ agenda
def calendar_accounts(user):
    return ConnectedAccount.objects.filter(user=user, provider__in=['gmail', 'outlook'], sync_calendar=True,
                                           status=ConnectedAccount.Status.ACTIVE)


def schedule_calendar_sync(interview):
    """À appeler quand un entretien est confirmé, déplacé ou annulé : mise à jour de l'agenda en arrière-plan."""
    if calendar_accounts(interview.application.candidate).exists():
        enqueue('kenno.integrations.tasks.sync_interview', queue='sync', interview_id=str(interview.pk))


def sync_interview(interview):
    for account in calendar_accounts(interview.application.candidate):
        link = CalendarEvent.objects.filter(account=account, interview=interview).first()
        if interview.status == 'cancelled':
            if link:
                providers.delete_event(account, link.external_id)
                link.delete()
            continue
        if interview.status not in ('confirmed', 'scheduled'):
            continue
        external_id = providers.upsert_event(account, interview, link.external_id if link else None)
        if link is None:
            CalendarEvent.objects.create(account=account, interview=interview, external_id=external_id)
