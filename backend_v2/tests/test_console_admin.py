"""
Tests d'intégration de la console d'administration (/console/) et de Django Admin (/amios/).
"""
import pytest
from django.test import Client
from django.urls import reverse

from kenno.accounts.models import User
from kenno.support.models import SupportTicket

pytestmark = pytest.mark.django_db


@pytest.fixture
def superuser(make_user):
    u = make_user(email='root@kenno.test', role=User.Role.ADMIN, is_staff=True)
    u.is_superuser = True
    u.save(update_fields=['is_superuser'])
    return u


@pytest.fixture
def admin_client(superuser):
    c = Client()
    c.force_login(superuser)
    return c


def test_django_admin_mounted_at_amios(admin_client, make_user):
    # Anonyme redirigé vers la connexion Django Admin
    anon = Client()
    assert anon.get('/amios/').status_code == 302

    # Candidat non-staff refusé (redirigé vers login admin)
    cand = make_user(email='cand-amios@kenno.test', role=User.Role.CANDIDATE)
    cand_client = Client()
    cand_client.force_login(cand)
    assert cand_client.get('/amios/').status_code == 302

    # Superuser accède à /amios/ et à la liste des utilisateurs
    resp = admin_client.get('/amios/')
    assert resp.status_code == 200
    assert 'Kenno' in resp.content.decode('utf-8')

    users_resp = admin_client.get('/amios/accounts/user/')
    assert users_resp.status_code == 200


def test_console_analytics_page_renders_real_charts(admin_client):
    for days in (30, 90, 365):
        resp = admin_client.get(f"{reverse('console-analytics')}?days={days}")
        assert resp.status_code == 200
        html = resp.content.decode('utf-8')
        assert 'kenno-analytics-data' in html
        assert 'chartGrowth' in html
        assert 'chartAppStatus' in html
        assert 'chartJobSources' in html
        assert 'chartTopCompanies' in html
        assert 'chartAiUsage' in html


def test_console_superuser_pages_and_global_search(admin_client, make_user):
    target = make_user(email='alice@kenno.test', role=User.Role.CANDIDATE)
    ticket = SupportTicket.objects.create(
        reference='TK-9001',
        user=target,
        name='Alice',
        email=target.email,
        topic=SupportTicket.Topic.QUESTION,
        subject='Besoin aide CV',
    )

    # Pages principales
    for url in (
        reverse('console-applications'),
        reverse('console-support'),
        f"{reverse('console-moderation')}?tab=jobs",
        f"{reverse('console-moderation')}?tab=conversations",
        f"{reverse('console-moderation')}?tab=history",
        f"{reverse('console-jobs')}?tab=external",
    ):
        assert admin_client.get(url).status_code == 200

    # Recherche globale
    search_resp = admin_client.get(f"{reverse('console-search')}?q=TK-9001")
    assert search_resp.status_code == 200
    assert 'TK-9001' in search_resp.content.decode('utf-8')

    # Réponse staff + changement de statut sur un ticket support
    r_reply = admin_client.post(
        reverse('console-support-action', args=[ticket.pk]),
        {'action': 'reply', 'body': 'Bonjour Alice, nous regardons cela.'},
    )
    assert r_reply.status_code == 302
    assert ticket.messages.filter(from_staff=True).count() == 1

    r_status = admin_client.post(
        reverse('console-support-action', args=[ticket.pk]),
        {'action': 'set_status', 'status': SupportTicket.Status.RESOLVED},
    )
    assert r_status.status_code == 302
    ticket.refresh_from_db()
    assert ticket.status == SupportTicket.Status.RESOLVED


def test_console_superuser_user_controls(admin_client, make_user):
    target = make_user(email='bob@kenno.test', role=User.Role.CANDIDATE)
    target.mfa_enabled = True
    target.mfa_secret = 'JBSWY3DPEHPK3PXP'
    target.email_verified_at = None
    target.save(update_fields=['mfa_enabled', 'mfa_secret', 'email_verified_at'])

    url = reverse('console-user-moderate', args=[target.pk])

    assert admin_client.post(url, {'action': 'set_role', 'role': User.Role.RECRUITER}).status_code == 302
    assert admin_client.post(url, {'action': 'toggle_staff'}).status_code == 302
    assert admin_client.post(url, {'action': 'verify_email'}).status_code == 302
    assert admin_client.post(url, {'action': 'reset_mfa'}).status_code == 302

    target.refresh_from_db()
    assert target.role == User.Role.RECRUITER
    assert target.is_staff is True
    assert target.email_verified_at is not None
    assert target.mfa_enabled is False
    assert target.mfa_secret == ''


def test_console_dedicated_user_create_and_edit_pages(admin_client):
    from django.contrib.auth.models import Group

    grp = Group.objects.create(name='Support Staff')

    # 1. Création via la page dédiée
    assert admin_client.get(reverse('console-user-create')).status_code == 200
    r_create = admin_client.post(
        reverse('console-user-create'),
        {
            'email': 'claire@ekenno.com',
            'first_name': 'Claire',
            'last_name': 'Dupont',
            'phone': '0600000000',
            'locale': 'fr',
            'role': User.Role.RECRUITER,
            'status': User.Status.ACTIVE,
            'verify_email': 'on',
            'password1': 'Kenno-Strong-2026!',
            'password2': 'Kenno-Strong-2026!',
        },
    )
    assert r_create.status_code == 302
    created = User.objects.get(email='claire@ekenno.com')
    assert created.email_verified is True

    # 2. Page dédiée d'édition (GET)
    detail_url = reverse('console-user-detail', args=[created.pk])
    r_get = admin_client.get(detail_url)
    assert r_get.status_code == 200
    assert 'Claire Dupont' in r_get.content.decode('utf-8')

    # 3. Édition profil + rôle + groupes (POST)
    r_save = admin_client.post(
        detail_url,
        {
            'action': 'save_profile',
            'tab': 'access',
            'email': 'claire.dupont@ekenno.com',
            'first_name': 'Claire',
            'last_name': 'Martin',
            'phone': '0611223344',
            'locale': 'en',
            'role': User.Role.ADMIN,
            'status': User.Status.ACTIVE,
            'suspended_reason': '',
            'is_staff': 'on',
            'groups': [grp.id],
        },
    )
    assert r_save.status_code == 302
    created.refresh_from_db()
    assert created.email == 'claire.dupont@ekenno.com'
    assert created.last_name == 'Martin'
    assert created.is_staff is True
    assert list(created.groups.all()) == [grp]

    # 4. Changement de mot de passe
    r_pwd = admin_client.post(
        detail_url,
        {
            'action': 'set_password',
            'new_password1': 'Nouveau-Pass-2026!',
            'new_password2': 'Nouveau-Pass-2026!',
        },
    )
    assert r_pwd.status_code == 302
    created.refresh_from_db()
    assert created.check_password('Nouveau-Pass-2026!') is True

    # 5. Suppression définitive
    r_del = admin_client.post(detail_url, {'action': 'delete_user'})
    assert r_del.status_code == 302
    assert not User.objects.filter(pk=created.pk).exists()


@pytest.mark.django_db(transaction=True)
def test_mfa_trusted_device_3_days_for_admin_and_recruiter(make_user):
    import re
    from django.core import mail

    def _last_otp():
        msg = mail.outbox[-1]
        body = msg.body + ''.join(alt[0] for alt in getattr(msg, 'alternatives', []))
        return re.search(r'\b(\d{6})\b', body).group(1)

    # --- Admin ---
    admin_u = make_user(email='trust-admin@kenno.test', role=User.Role.ADMIN, is_staff=True)
    c = Client()
    # 1re connexion -> OTP requis
    r1 = c.post(reverse('console-login'), {'email': admin_u.email, 'password': 'Kenno-Test-2026!'})
    assert r1.status_code == 302 and r1.url == reverse('console-mfa')
    r_mfa = c.post(reverse('console-mfa'), {'code': _last_otp()})
    assert r_mfa.status_code == 302 and r_mfa.url == reverse('console-home')
    assert 'kenno_console_mfa_ok' in c.cookies

    # Déconnexion puis reconnexion immédiate (< 3 jours) -> accès direct sans OTP
    c.get(reverse('console-logout'))
    r2 = c.post(reverse('console-login'), {'email': admin_u.email, 'password': 'Kenno-Test-2026!'})
    assert r2.status_code == 302 and r2.url == reverse('console-home')

    # Changement de mot de passe -> cookie invalidé, OTP redemandé
    c.get(reverse('console-logout'))
    admin_u.set_password('New-Pass-2026!')
    admin_u.save(update_fields=['password'])
    r3 = c.post(reverse('console-login'), {'email': admin_u.email, 'password': 'New-Pass-2026!'})
    assert r3.status_code == 302 and r3.url == reverse('console-mfa')

    # --- Recruteur ---
    rec_u = make_user(email='trust-rec@kenno.test', role=User.Role.RECRUITER)
    rc = Client()
    rr1 = rc.post(reverse('recruit-login'), {'email': rec_u.email, 'password': 'Kenno-Test-2026!'})
    assert rr1.status_code == 302 and rr1.url == reverse('recruit-login-mfa')
    rr_mfa = rc.post(reverse('recruit-login-mfa'), {'code': _last_otp()})
    assert rr_mfa.status_code == 302 and rr_mfa.url == reverse('recruit-dashboard')
    assert 'kenno_recruit_mfa_ok' in rc.cookies

    rc.get(reverse('recruit-logout'))
    rr2 = rc.post(reverse('recruit-login'), {'email': rec_u.email, 'password': 'Kenno-Test-2026!'})
    assert rr2.status_code == 302 and rr2.url == reverse('recruit-dashboard')
