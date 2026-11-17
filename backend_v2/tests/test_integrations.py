"""Outils connectés, rappels d'entretien, mes signalements, export RGPD complet.

Les appels HTTP à Google / Microsoft sont remplacés par des fonctions de test (on ne peut pas appeler leurs
serveurs en test) ; tout le reste (chiffrement, rattachement, frise, notifications, agenda) est le vrai code."""
from datetime import datetime, timedelta, timezone as dt_timezone

import pytest
from django.core import mail
from django.test import override_settings
from django.utils import timezone

from kenno.applications.models import Interview
from kenno.applications.tasks import send_interview_reminders
from kenno.integrations import providers
from kenno.integrations.models import CalendarEvent, ConnectedAccount, ImportedEmail
from kenno.notifications.models import Notification
from tests.test_applications import apply, world  # noqa: F401  (fixture partagée)

pytestmark = pytest.mark.django_db(transaction=True)

GOOGLE = {'GOOGLE_WEB_CLIENT_ID': 'test-client', 'GOOGLE_WEB_CLIENT_SECRET': 'test-secret'}


@pytest.fixture
def google(monkeypatch):
    calls = {'events': []}
    monkeypatch.setattr(providers, 'exchange_code', lambda p, code, uri, verifier='': {
        'access_token': 'at-123', 'refresh_token': 'rt-456', 'expires_in': 3600, 'scope': 'email gmail'})
    monkeypatch.setattr(providers, 'identity', lambda account: {'email': 'camille.durand@gmail.com'})

    def messages(account, domains, since):
        calls['domains'] = domains
        received = datetime.now(dt_timezone.utc)
        return [('m1', 'Nadia Martin <rh@fiducial.test>', 'Proposition d’entretien', 'Seriez-vous disponible…',
                 received),
                ('m2', 'Newsletter <news@autre.test>', 'Promo', '…', received)]
    monkeypatch.setattr(providers, 'gmail_messages', messages)

    def upsert(account, interview, external_id=None):
        calls['events'].append(('upsert', external_id))
        return external_id or 'evt-1'
    monkeypatch.setattr(providers, 'upsert_event', upsert)
    monkeypatch.setattr(providers, 'delete_event', lambda account, eid: calls['events'].append(('delete', eid)))
    return calls


@override_settings(**GOOGLE)
def test_gmail_connect_sync_and_calendar(world, google):
    api = world['api']
    tools = {t['provider']: t for t in api.get('/api/v1/me/connected-accounts/').data}
    assert tools['gmail']['available'] is True and tools['outlook']['available'] is False
    app_id = apply(world)['id']
    r = api.post('/api/v1/me/connected-accounts/gmail/', {
        'code': 'auth-code', 'redirect_uri': 'https://kenno.app/oauth', 'code_verifier': 'v'}, format='json')
    assert r.status_code == 201 and r.data['connected'] and r.data['email'] == 'camille.durand@gmail.com'
    account = ConnectedAccount.objects.get(user=world['candidate'])
    # Jetons chiffrés en base, lisibles par le serveur seulement.
    assert 'at-123' not in account.access_token and providers.decrypt(account.access_token) == 'at-123'
    # Synchro lancée à la connexion : seul l'e-mail venant du domaine de l'entreprise est rattaché.
    assert google['domains'] == ['fiducial.test']
    email = ImportedEmail.objects.get()
    assert email.application_id.hex == app_id.replace('-', '') and email.hint == 'interview'
    events = api.get(f'/api/v1/applications/{app_id}/').data['events']
    assert events[-1]['kind'] == 'email_received' and 'Proposition' in events[-1]['label']
    assert Notification.objects.filter(user=world['candidate'], title='Réponse de Cabinet Fiducial').exists()
    # Entretien confirmé → ajouté à l'agenda ; annulé → retiré.
    interview = Interview.objects.create(application_id=app_id, scheduled_by=world['owner'],
                                         starts_at=timezone.now() + timedelta(days=4))
    api.post(f'/api/v1/interviews/{interview.pk}/confirm/')
    assert CalendarEvent.objects.filter(interview=interview, external_id='evt-1').exists()
    api.post(f'/api/v1/interviews/{interview.pk}/cancel/', {'reason': 'Empêchement'}, format='json')
    assert ('delete', 'evt-1') in google['events'] and not CalendarEvent.objects.exists()
    # Déconnexion : tout est effacé.
    assert api.delete('/api/v1/me/connected-accounts/gmail/').status_code == 204
    assert not ConnectedAccount.objects.exists()


def test_tool_not_configured_is_explicit(world):
    r = world['api'].post('/api/v1/me/connected-accounts/outlook/', {
        'code': 'x', 'redirect_uri': 'https://kenno.app/oauth'}, format='json')
    assert r.status_code == 503 and 'configurée' in r.data['detail']


def test_interview_reminder_sent_once(world):
    app_id = apply(world)['id']
    interview = Interview.objects.create(application_id=app_id, scheduled_by=world['owner'],
                                         starts_at=timezone.now() + timedelta(hours=20), video_url='https://m.test/x')
    Interview.objects.create(application_id=app_id, scheduled_by=world['owner'],
                             starts_at=timezone.now() + timedelta(days=3))     # trop tôt pour un rappel
    mail.outbox.clear()
    assert send_interview_reminders() == 1
    assert send_interview_reminders() == 0
    interview.refresh_from_db()
    assert interview.reminder_sent_at is not None
    assert any('Rappel : entretien Cabinet Fiducial' in m.subject for m in mail.outbox)
    assert Notification.objects.filter(user=world['owner'], title='Entretien demain').exists()


def test_my_reports_and_cancel(world):
    api, job = world['api'], world['job']
    assert api.post(f'/api/v1/jobs/{job.pk}/report/', {'reason': 'wrong_info'}, format='json').status_code == 201
    assert api.get('/api/v1/jobs/').data['count'] == 0
    reports = api.get('/api/v1/me/reports/').data
    assert reports[0]['job']['title'] == job.title and reports[0]['status'] == 'open'
    assert api.delete(f"/api/v1/me/reports/{reports[0]['id']}/").status_code == 204
    assert api.get('/api/v1/jobs/').data['count'] == 1
    job.refresh_from_db()
    assert job.flag == 'ok'


def test_gdpr_export_covers_every_module(world):
    from kenno.core.privacy import build_export
    apply(world)
    data = build_export(world['candidate'])
    for section in ('applications', 'conversations', 'notifications', 'job_activity', 'support_tickets',
                    'connected_accounts', 'candidate_profile'):
        assert section in data
    assert data['applications'][0]['job'] == 'Assistant comptable'
    assert data['conversations'][0]['messages'][0]['from'] == 'recruiter'
