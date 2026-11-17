"""Comptes : chaque parcours via l'API, e-mails réels captés (locmem), base PostgreSQL."""
import io
import re
import time
from datetime import timedelta

import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from django.core import mail
from django.utils import timezone
from PIL import Image
from rest_framework.test import APIClient

from kenno.accounts import oauth
from kenno.accounts.models import EmailCode, LegalAcceptance, SocialAccount, User
from kenno.companies.models import Company, Membership

PASSWORD = 'Kenno-Test-2026!'
pytestmark = pytest.mark.django_db(transaction=True)


def register(api, **extra):
    data = {'email': 'lea@example.test', 'password': PASSWORD, 'first_name': 'Léa', 'last_name': 'Martin',
            'accept_terms': True, **extra}
    return api.post('/api/v1/auth/register/', data, format='json')


def last_code():
    body = mail.outbox[-1].body
    return re.search(r'\b(\d{6})\b', body).group(1)


def bearer(api, access):
    api.credentials(HTTP_AUTHORIZATION=f'Bearer {access}')


# ------------------------------------------------------------------ inscription
def test_register_candidate_sends_code_and_records_terms(api):
    r = register(api)
    assert r.status_code == 201, r.data
    assert r.data['user']['role'] == 'candidate' and r.data['user']['email_verified'] is False
    assert r.data['access'] and r.data['refresh']
    assert len(mail.outbox) == 1 and mail.outbox[0].to == ['lea@example.test']
    assert LegalAcceptance.objects.filter(user__email='lea@example.test', document='conditions').exists()


def test_register_recruiter_creates_pending_company(api):
    r = register(api, email='rh@acme.test', role='recruiter', company_name='Acme Robotics')
    assert r.status_code == 201, r.data
    company = Company.objects.get(name='Acme Robotics')
    assert company.status == Company.Status.PENDING
    assert Membership.objects.get(company=company).role == Membership.Role.OWNER
    assert r.data['user']['company']['status'] == 'pending'


def test_register_errors_use_single_format(api):
    register(api)
    dup = register(api)
    assert dup.status_code == 409 and dup.data['code'] == 'conflict'
    weak = register(api, email='x@example.test', password='123')
    assert weak.status_code == 400 and 'password' in weak.data['fields']
    no_terms = register(api, email='y@example.test', accept_terms=False)
    assert 'accept_terms' in no_terms.data['fields']
    recruiter_no_company = register(api, email='z@example.test', role='recruiter')
    assert 'company_name' in recruiter_no_company.data['fields']


def test_unknown_field_is_rejected_not_ignored(api):
    r = register(api, email='u@example.test', favourite_color='bleu')
    assert r.status_code == 400 and 'favourite_color' in r.data['fields']


# ------------------------------------------------------------------ connexion / jetons
def test_login_and_suspended_account(api, make_user):
    make_user(email='a@example.test', password=PASSWORD)
    bad = api.post('/api/v1/auth/login/', {'email': 'a@example.test', 'password': 'faux'}, format='json')
    assert bad.status_code == 401
    ok = api.post('/api/v1/auth/login/', {'email': 'A@Example.test', 'password': PASSWORD}, format='json')
    assert ok.status_code == 200 and ok.data['user']['email'] == 'a@example.test'
    User.objects.filter(email='a@example.test').update(status=User.Status.SUSPENDED)
    sus = api.post('/api/v1/auth/login/', {'email': 'a@example.test', 'password': PASSWORD}, format='json')
    assert sus.status_code == 403
    bearer(api, ok.data['access'])
    assert api.get('/api/v1/auth/session/').status_code == 401   # jeton d'un compte suspendu refusé


def test_refresh_rotates_and_logout_revokes(api):
    tokens = register(api).data
    r1 = api.post('/api/v1/auth/refresh/', {'refresh': tokens['refresh']}, format='json')
    assert r1.status_code == 200
    reused = api.post('/api/v1/auth/refresh/', {'refresh': tokens['refresh']}, format='json')
    assert reused.status_code == 401, "un refresh déjà utilisé ne doit plus marcher"
    api.post('/api/v1/auth/logout/', {'refresh': r1.data['refresh']}, format='json')
    after = api.post('/api/v1/auth/refresh/', {'refresh': r1.data['refresh']}, format='json')
    assert after.status_code == 401


# ------------------------------------------------------------------ e-mail
def test_verify_email_code(api):
    tokens = register(api).data
    bearer(api, tokens['access'])
    wrong = api.post('/api/v1/auth/verify-email/', {'code': '000000' if last_code() != '000000' else '111111'},
                     format='json')
    assert wrong.status_code == 400 and 'restant' in wrong.data['fields']['code'][0]
    ok = api.post('/api/v1/auth/verify-email/', {'code': last_code()}, format='json')
    assert ok.status_code == 200 and ok.data['email_verified'] is True
    assert mail.outbox[-1].subject == 'Bienvenue sur Kenno'
    again = api.post('/api/v1/auth/verify-email/resend/', format='json')
    assert again.status_code == 409


def test_code_expires_and_attempts_are_limited(api, make_user):
    from kenno.accounts import services
    user = make_user(email='c@example.test')
    services.issue_code(user, EmailCode.Purpose.VERIFY)
    api.force_authenticate(user)
    for _ in range(5):
        api.post('/api/v1/auth/verify-email/', {'code': '999999'}, format='json')
    blocked = api.post('/api/v1/auth/verify-email/', {'code': last_code()}, format='json')
    assert blocked.status_code == 400 and 'Trop' in blocked.data['fields']['code'][0]
    services.issue_code(user, EmailCode.Purpose.VERIFY)
    EmailCode.objects.filter(user=user, used_at__isnull=True).update(expires_at=timezone.now() - timedelta(seconds=1))
    expired = api.post('/api/v1/auth/verify-email/', {'code': last_code()}, format='json')
    assert 'expiré' in expired.data['fields']['code'][0]


# ------------------------------------------------------------------ mots de passe
def test_password_reset_does_not_leak_and_revokes_sessions(api, make_user):
    make_user(email='p@example.test', password=PASSWORD)
    old = api.post('/api/v1/auth/login/', {'email': 'p@example.test', 'password': PASSWORD}, format='json').data
    unknown = api.post('/api/v1/auth/password/forgot/', {'email': 'nobody@example.test'}, format='json')
    known = api.post('/api/v1/auth/password/forgot/', {'email': 'p@example.test'}, format='json')
    assert unknown.status_code == known.status_code == 200 and unknown.data == known.data
    r = api.post('/api/v1/auth/password/reset/', {'email': 'p@example.test', 'code': last_code(),
                                                   'new_password': 'Nouveau-Mot-2026!'}, format='json')
    assert r.status_code == 200, r.data
    assert 'modifié' in mail.outbox[-1].subject
    assert api.post('/api/v1/auth/refresh/', {'refresh': old['refresh']}, format='json').status_code == 401
    assert api.post('/api/v1/auth/login/', {'email': 'p@example.test', 'password': 'Nouveau-Mot-2026!'},
                    format='json').status_code == 200


def test_change_password_requires_current(auth):
    api, user = auth(email='cp@example.test', password=PASSWORD)
    bad = api.post('/api/v1/auth/password/change/', {'current_password': 'faux', 'new_password': 'Autre-Mot-2026!'},
                   format='json')
    assert 'current_password' in bad.data['fields']
    ok = api.post('/api/v1/auth/password/change/', {'current_password': PASSWORD, 'new_password': 'Autre-Mot-2026!'},
                  format='json')
    assert ok.status_code == 200 and ok.data['access']


# ------------------------------------------------------------------ OAuth (signature RSA réelle)
@pytest.fixture
def google_key(monkeypatch):
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    monkeypatch.setattr(oauth, 'signing_key', lambda provider, token: key.public_key())

    def make(**claims):
        now = int(time.time())
        payload = {'iss': 'https://accounts.google.com', 'aud': 'test-google-client', 'sub': 'g-123',
                   'email': 'g@example.test', 'email_verified': True, 'given_name': 'Gaëlle', 'family_name': 'Roux',
                   'iat': now, 'exp': now + 600, **claims}
        return jwt.encode(payload, key, algorithm='RS256')
    return make


def test_google_login_creates_then_reuses_account(api, google_key):
    r = api.post('/api/v1/auth/oauth/google/', {'id_token': google_key()}, format='json')
    assert r.status_code == 201, r.data
    assert r.data['user']['email_verified'] is True and r.data['user']['first_name'] == 'Gaëlle'
    again = api.post('/api/v1/auth/oauth/google/', {'id_token': google_key()}, format='json')
    assert again.status_code == 200 and again.data['user']['id'] == r.data['user']['id']
    assert SocialAccount.objects.count() == 1


def test_google_rejects_forged_or_foreign_tokens(api, google_key):
    assert api.post('/api/v1/auth/oauth/google/', {'id_token': google_key(aud='autre-app')},
                    format='json').status_code == 401
    assert api.post('/api/v1/auth/oauth/google/', {'id_token': google_key(exp=int(time.time()) - 10)},
                    format='json').status_code == 401
    other_key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    forged = jwt.encode({'iss': 'https://accounts.google.com', 'aud': 'test-google-client', 'sub': 'x',
                         'iat': int(time.time()), 'exp': int(time.time()) + 600}, other_key, algorithm='RS256')
    assert api.post('/api/v1/auth/oauth/google/', {'id_token': forged}, format='json').status_code == 401
    unverified = api.post('/api/v1/auth/oauth/google/', {'id_token': google_key(sub='g-9', email_verified=False)},
                          format='json')
    assert unverified.status_code == 400


def test_oauth_unconfigured_provider_is_unavailable(api, settings):
    settings.APPLE_OAUTH_CLIENT_IDS = []
    r = api.post('/api/v1/auth/oauth/apple/', {'id_token': 'x'}, format='json')
    assert r.status_code == 503 and r.data['code'] == 'unavailable'


# ------------------------------------------------------------------ compte, photo, réglages
def png_bytes():
    buf = io.BytesIO()
    Image.new('RGB', (64, 64), (254, 206, 29)).save(buf, 'PNG')
    buf.seek(0)
    buf.name = 'photo.png'
    return buf


def test_account_avatar_and_signed_download(auth, api):
    client, user = auth(email='av@example.test')
    r = client.put('/api/v1/me/account/avatar/', {'file': png_bytes()}, format='multipart')
    assert r.status_code == 200 and r.data['avatar_url']
    url = r.data['avatar_url']
    anonymous = APIClient()
    got = anonymous.get(url)
    assert got.status_code == 200 and got['Content-Type'] == 'image/png'
    tampered = url.rstrip('/')[:-3] + 'abc/'
    assert anonymous.get(tampered).status_code == 404
    fake = io.BytesIO(b'%PDF-1.4 not an image')
    fake.name = 'photo.png'
    assert client.put('/api/v1/me/account/avatar/', {'file': fake}, format='multipart').status_code == 400


def test_settings_validate_notification_types(auth):
    api, _ = auth(email='st@example.test')
    ok = api.patch('/api/v1/me/settings/', {'notifications': {'message': {'email': False}}, 'theme': 'dark'},
                   format='json')
    assert ok.status_code == 200 and ok.data['notifications']['message']['email'] is False
    assert ok.data['notifications']['message']['push'] is True
    bad = api.patch('/api/v1/me/settings/', {'notifications': {'inconnu': {'email': True}}}, format='json')
    assert bad.status_code == 400


# ------------------------------------------------------------------ RGPD
def test_export_sends_working_download_link(auth):
    api, user = auth(email='ex@example.test', first_name='Ex')
    r = api.post('/api/v1/me/account/export/')
    assert r.status_code == 202
    msg = mail.outbox[-1]
    assert 'export' in msg.subject.lower()
    link = re.search(r'(/api/v1/files/[^\s"<]+)', msg.alternatives[0][0]).group(1)
    file = APIClient().get(link)
    assert file.status_code == 200 and b'"email": "ex@example.test"' in b''.join(file.streaming_content)


def test_deletion_then_cancel_by_login_then_erasure(api, make_user):
    from kenno.accounts import services, tasks
    user = make_user(email='del@example.test', password=PASSWORD)
    api.force_authenticate(user)
    assert api.post('/api/v1/me/account/deletion/', {'password': 'faux'}, format='json').status_code == 400
    assert api.post('/api/v1/me/account/deletion/', {'password': PASSWORD}, format='json').status_code == 202
    user.refresh_from_db()
    assert user.status == User.Status.DELETION_PENDING
    login = APIClient().post('/api/v1/auth/login/', {'email': 'del@example.test', 'password': PASSWORD}, format='json')
    assert login.status_code == 200 and login.data['user']['status'] == 'active'
    # Nouvelle demande, délai écoulé : la tâche quotidienne efface le compte.
    services.request_deletion(User.objects.get(pk=user.pk), password=PASSWORD)
    User.objects.filter(pk=user.pk).update(deletion_requested_at=timezone.now() - timedelta(days=31))
    assert tasks.erase_due_accounts() == 1
    erased = User.objects.get(pk=user.pk)
    assert erased.status == User.Status.DELETED and erased.email.endswith('@kenno.invalid')
    assert erased.first_name == '' and not erased.has_usable_password()


# ------------------------------------------------------------------ référentiels et santé
def test_health_public(api):
    r = api.get('/api/v1/health/')
    assert r.status_code == 200 and r.data['status'] in ('ok', 'degraded')


def test_change_email_before_and_after_verification(api, make_user):
    r = register(api)
    bearer(api, r.data['access'])
    # Faute de frappe à l'inscription : adresse remplacée tout de suite, nouveau code à la bonne adresse.
    r = api.post('/api/v1/auth/email/change/', {'email': 'lea.martin@example.test'}, format='json')
    assert r.status_code == 200 and r.data['next'] == 'verify'
    assert mail.outbox[-1].to == ['lea.martin@example.test']
    assert api.post('/api/v1/auth/verify-email/', {'code': last_code()}, format='json').data['email_verified']
    # Adresse vérifiée : mot de passe exigé, code envoyé à la nouvelle adresse, changement après confirmation.
    make_user(email='pris@example.test')
    assert api.post('/api/v1/auth/email/change/', {'email': 'pris@example.test', 'password': PASSWORD},
                    format='json').status_code == 400
    assert api.post('/api/v1/auth/email/change/', {'email': 'lea@nouvelle.test', 'password': 'faux'},
                    format='json').status_code == 400
    r = api.post('/api/v1/auth/email/change/', {'email': 'lea@nouvelle.test', 'password': PASSWORD}, format='json')
    assert r.data['next'] == 'confirm' and r.data['user']['email'] == 'lea.martin@example.test'
    assert mail.outbox[-1].to == ['lea@nouvelle.test']
    r = api.post('/api/v1/auth/email/confirm/', {'code': last_code()}, format='json')
    assert r.status_code == 200 and r.data['email'] == 'lea@nouvelle.test'
    assert mail.outbox[-1].to == ['lea.martin@example.test']          # alerte à l'ancienne adresse


def test_emails_embed_official_logo(api):
    register(api)
    msg = mail.outbox[-1]
    html = msg.alternatives[0][0]
    assert 'cid:kenno-logo"' in html and 'cid:kenno-logo-on-dark"' in html and '<svg' not in html.split('<body')[1][:2000]
    message = msg.message()
    cids = {part['Content-ID'] for part in message.walk() if part.get('Content-ID')}
    assert {'<kenno-logo>', '<kenno-logo-on-dark>'} <= cids
    related = [p for p in message.walk() if p.get_content_type() == 'multipart/related']
    assert len(related) == 1
