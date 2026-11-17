"""
Tests d'intégration de l'espace Web Recruteur et Console Admin (Lot 1).
"""
import io
import re
import pytest
from django.core import mail
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client
from django.urls import reverse

from kenno.accounts.models import EmailCode, User
from kenno.companies.models import Company, Membership
from kenno.recruit_web.forms import validate_luhn

pytestmark = pytest.mark.django_db(transaction=True)


@pytest.fixture
def client():
    return Client()


def test_validate_luhn_siret():
    # SIRET avec checksum valide
    assert validate_luhn('36252187900035') is True
    # SIRET invalide
    assert validate_luhn('12345678901234') is False
    # Trop court
    assert validate_luhn('12345') is False


def _extract_otp_from_last_mail() -> str:
    msg = mail.outbox[-1]
    body = msg.body + ''.join(alt[0] for alt in getattr(msg, 'alternatives', []))
    match = re.search(r'\b(\d{6})\b', body)
    assert match, 'Code OTP à 6 chiffres introuvable dans le dernier e-mail'
    return match.group(1)


def test_recruiter_login_page_renders(client):
    response = client.get(reverse('recruit-login'))
    assert response.status_code == 200
    html = response.content.decode('utf-8')
    assert 'Se connecter' in html
    assert 'kenno-logo.svg' in html


def test_recruiter_login_failure_for_candidate(client, make_user):
    user = make_user(email='candidat@test.com', role=User.Role.CANDIDATE)
    response = client.post(reverse('recruit-login'), {
        'email': 'candidat@test.com',
        'password': 'Kenno-Test-2026!',
    })
    assert response.status_code == 200
    assert 'espace candidat' in response.content.decode('utf-8')


def test_recruiter_login_success(client, make_user):
    make_user(email='recruteur@test.com', role=User.Role.RECRUITER)
    response = client.post(reverse('recruit-login'), {
        'email': 'recruteur@test.com',
        'password': 'Kenno-Test-2026!',
    })
    assert response.status_code == 302
    assert response.url == reverse('recruit-login-mfa')

    # Page OTP unifiée à 6 cases
    mfa_get = client.get(reverse('recruit-login-mfa'))
    assert mfa_get.status_code == 200
    assert 'kenno-otp-slot' in mfa_get.content.decode('utf-8')

    # Validation avec le vrai code envoyé par e-mail
    code = _extract_otp_from_last_mail()
    mfa_post = client.post(reverse('recruit-login-mfa'), {'code': code})
    assert mfa_post.status_code == 302
    assert mfa_post.url == reverse('recruit-dashboard')


def test_recruiter_onboarding_full_flow(client):
    # 1. Étape 1 : Société
    resp1_get = client.get(reverse('recruit-register'))
    assert resp1_get.status_code == 200
    assert 'Créer un compte entreprise' in resp1_get.content.decode('utf-8')

    step1_data = {
        'company_name': 'Acme Corp',
        'company_email': 'contact@acme.test',
        'company_phone': '0123456789',
        'website': 'https://acme.test',
        'size': '11-50',
        'industry': 'Technologies',
        'city_name': 'Paris',
        'accept_terms': True,
    }
    resp1_post = client.post(reverse('recruit-register'), step1_data)
    assert resp1_post.status_code == 302
    assert resp1_post.url == reverse('recruit-register-step2')

    # 2. Étape 2 : Responsable
    resp2_get = client.get(reverse('recruit-register-step2'))
    assert resp2_get.status_code == 200
    assert 'Informations du responsable' in resp2_get.content.decode('utf-8')

    step2_data = {
        'first_name': 'Claire',
        'last_name': 'Dubois',
        'function_title': 'DRH / Directeur des Ressources Humaines',
        'manager_email': 'claire@acme.test',
        'manager_phone': '0612345678',
        'locale': 'fr',
    }
    resp2_post = client.post(reverse('recruit-register-step2'), step2_data)
    assert resp2_post.status_code == 302
    assert resp2_post.url == reverse('recruit-register-step3')

    # 3. Étape 3 : Justificatif et SIRET
    resp3_get = client.get(reverse('recruit-register-step3'))
    assert resp3_get.status_code == 200
    assert 'Vérification du compte' in resp3_get.content.decode('utf-8')

    # Fichier PDF fictif
    pdf_content = b"%PDF-1.4 sample kbis content"
    test_pdf = SimpleUploadedFile("kbis_acme.pdf", pdf_content, content_type="application/pdf")

    step3_data = {
        'siret': '36252187900035',  # Luhn valide
        'document': test_pdf,
        'attestation': True,
    }
    resp3_post = client.post(reverse('recruit-register-step3'), step3_data)
    assert resp3_post.status_code == 302
    assert resp3_post.url == reverse('recruit-activate')

    # Vérification en base de données
    user = User.objects.get(email='claire@acme.test')
    assert user.role == User.Role.RECRUITER
    assert user.first_name == 'Claire'
    assert user.last_name == 'Dubois'
    assert user.email_verified_at is None

    company = Company.objects.get(name='Acme Corp')
    assert company.siret == '36252187900035'
    assert company.status == Company.Status.PENDING
    assert company.verification_document is not None

    membership = Membership.objects.get(company=company, user=user)
    assert membership.role == Membership.Role.OWNER

    # 4. Activation du compte
    # Récupération du code d'activation envoyé
    email_code_entry = EmailCode.objects.filter(user=user, purpose=EmailCode.Purpose.VERIFY).first()
    assert email_code_entry is not None

    # Simuler la récupération du code en clair (ou calcul hmac)
    # Dans nos tests, appelons directement check_code ou testons le formulaire avec le bon code
    # Pour tester le formulaire d'activation web, créons un code contrôlé
    from kenno.accounts.services import issue_code
    code_val = issue_code(user, EmailCode.Purpose.VERIFY)

    resp_act_get = client.get(reverse('recruit-activate'))
    assert resp_act_get.status_code == 200
    assert 'Activez votre compte' in resp_act_get.content.decode('utf-8')

    resp_act_post = client.post(reverse('recruit-activate'), {
        'email': 'claire@acme.test',
        'code': code_val,
        'password': 'SecureP@ssword2026!',
        'password_confirm': 'SecureP@ssword2026!',
    })
    assert resp_act_post.status_code == 302
    assert resp_act_post.url == reverse('recruit-dashboard')

    user.refresh_from_db()
    assert user.email_verified_at is not None
    assert user.check_password('SecureP@ssword2026!') is True


def test_console_admin_login_and_mfa_flow(client, make_user):
    admin = make_user(email='superadmin@kenno.com', role=User.Role.ADMIN, is_staff=True)
    
    # 1. Page de connexion console
    resp_login_get = client.get(reverse('console-login'))
    assert resp_login_get.status_code == 200
    assert 'Connexion administrateur' in resp_login_get.content.decode('utf-8')

    # 2. POST identifiants corrects
    resp_login_post = client.post(reverse('console-login'), {
        'email': 'superadmin@kenno.com',
        'password': 'Kenno-Test-2026!',
    })
    assert resp_login_post.status_code == 302
    assert resp_login_post.url == reverse('console-mfa')

    # 3. Écran MFA unifié à 6 cases
    resp_mfa_get = client.get(reverse('console-mfa'))
    assert resp_mfa_get.status_code == 200
    mfa_html = resp_mfa_get.content.decode('utf-8')
    assert 'Vérification en deux étapes' in mfa_html
    assert 'kenno-otp-slot' in mfa_html

    # 4. Le faux code 000000 est rejeté (aucun bypass)
    resp_bad = client.post(reverse('console-mfa'), {'code': '000000'})
    assert resp_bad.status_code == 200

    # 5. Validation avec le vrai code OTP envoyé par e-mail
    code = _extract_otp_from_last_mail()
    resp_mfa_post = client.post(reverse('console-mfa'), {'code': code})
    assert resp_mfa_post.status_code == 302
    assert resp_mfa_post.url == reverse('console-home')

    # 6. Accueil console accessible
    resp_home = client.get(reverse('console-home'))
    assert resp_home.status_code == 200
    assert 'Console' in resp_home.content.decode('utf-8')


def test_unverified_company_cannot_publish_job_and_validation_enforced(client, make_user):
    import json
    from kenno.jobs.models import Job

    rec = make_user(email='pending-co@kenno.test', role=User.Role.RECRUITER)
    co = Company.objects.create(name='PendingCo', slug='pendingco', status=Company.Status.PENDING)
    Membership.objects.create(company=co, user=rec, role=Membership.Role.OWNER)
    client.force_login(rec)

    payload = {
        'title': 'Développeur Python',
        'summary': 'Super poste',
        'contract_type': 'cdi',
        'work_mode': 'hybrid',
        'experience_level': 'mid',
        'location': 'Paris',
        'description': 'Description complète du poste de développeur Python backend Django.',
        'skills_json': json.dumps(['Python', 'Django']),
        'missions_json': json.dumps(['Développer les API']),
        'requirements_json': json.dumps(['3 ans expérience']),
        'questions_json': json.dumps([]),
        'action': 'publish',
    }

    # 1. Entreprise non vérifiée -> sauvegardée en DRAFT, JAMAIS PUBLISHED
    r_create = client.post(reverse('recruit-job-new'), payload)
    assert r_create.status_code == 302
    job = Job.objects.get(company=co, title='Développeur Python')
    assert job.status == Job.Status.DRAFT

    # 2. Tentative de publication via JobStatusView -> bloquée
    r_pub = client.post(reverse('recruit-job-status', args=[job.pk]), {'status': 'publish'})
    assert r_pub.status_code == 302
    job.refresh_from_db()
    assert job.status == Job.Status.DRAFT

    # 3. Une fois l'entreprise vérifiée : champs manquants refusés à la publication
    co.status = Company.Status.VERIFIED
    co.save(update_fields=['status'])
    r_incomplete = client.post(reverse('recruit-job-new'), {'title': 'Incomplet', 'action': 'publish'})
    assert r_incomplete.status_code == 200
    assert not Job.objects.filter(company=co, title='Incomplet').exists()

    # 4. Entreprise vérifiée + offre complète -> publiée !
    r_ok = client.post(reverse('recruit-job-status', args=[job.pk]), {'status': 'publish'})
    assert r_ok.status_code == 302
    job.refresh_from_db()
    assert job.status == Job.Status.PUBLISHED
