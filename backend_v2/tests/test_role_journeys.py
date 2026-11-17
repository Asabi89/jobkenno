"""Recruitment journey across Django forms and the candidate client's API."""
import re
from datetime import timedelta

import pytest
from django.core import mail
from django.test import Client
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APIClient

from kenno.accounts.models import User
from kenno.companies.models import Company, Membership
from kenno.companies.services import create_company_for_owner
from kenno.core import files
from kenno.jobs.models import Job
from kenno.support.models import SupportTicket

pytestmark = pytest.mark.django_db(transaction=True)
PASSWORD = 'Kenno-Test-2026!'


def web_login(user, surface):
    client = Client(enforce_csrf_checks=True)
    page = reverse(f'{surface}-login')
    assert client.get(page).status_code == 200
    mfa = reverse('recruit-login-mfa' if surface == 'recruit' else 'console-mfa')
    login = form_post(client, page, {'email': user.email, 'password': PASSWORD})
    assert login.url == mfa
    message = next(item for item in reversed(mail.outbox) if item.to == [user.email])
    code = re.search(r'\b\d{6}\b', message.body).group()
    assert client.get(mfa).status_code == 200
    assert form_post(client, mfa, {'code': code}).status_code == 302
    return client


def form_post(client, url, data):
    return client.post(url, data, HTTP_X_CSRFTOKEN=client.cookies['csrftoken'].value)


def candidate_login(user):
    client = APIClient()
    login = client.post(reverse('auth-login'), {'email': user.email, 'password': PASSWORD}, format='json')
    assert login.status_code == 200, login.data
    client.credentials(HTTP_AUTHORIZATION=f"Bearer {login.data['access']}")
    return client


def test_visitor_reads_company_site():
    client = Client(enforce_csrf_checks=True)
    for page in ('home', 'features', 'pricing', 'demo', 'guides', 'blog', 'blog-list', 'help', 'contact'):
        assert client.get(reverse(f'entreprises-{page}')).status_code == 200, page
    assert client.get(reverse('recruit-jobs')).url == reverse('recruit-login')
    assert client.get(reverse('console-home')).url == reverse('console-login')


@pytest.mark.xfail(raises=TypeError, strict=True, reason='Public contact passes a nonexistent SupportTicket.message field')
def test_visitor_files_a_support_request():
    client = Client(enforce_csrf_checks=True)
    assert client.get(reverse('entreprises-contact')).status_code == 200
    response = form_post(client, reverse('entreprises-contact'), {
        'name': 'Morgan Martin', 'email': 'morgan@example.test', 'company': 'Atelier Horizon',
        'subject': 'demo', 'message': 'We want to open a second recruiting location.',
    })
    assert response.status_code == 302
    ticket = SupportTicket.objects.get(email='morgan@example.test')
    assert ticket.messages.filter(body__contains='We want to open a second recruiting location.').exists()


def test_admin_recruiter_and_candidate_share_one_hiring_journey(make_user, monkeypatch, tmp_path):
    from django.core.files.storage import FileSystemStorage

    monkeypatch.setattr(files, 'private_storage', FileSystemStorage(location=tmp_path))
    owner = make_user(email='owner@example.test', role=User.Role.RECRUITER, email_verified_at=timezone.now())
    company = create_company_for_owner(owner, 'Atelier Horizon')
    admin = make_user(email='admin@example.test', role=User.Role.ADMIN, is_staff=True)
    candidate = make_user(email='candidate@example.test', first_name='Morgan', email_verified_at=timezone.now())

    console = web_login(admin, 'console')
    for page in ('home', 'companies', 'jobs', 'moderation', 'candidates', 'users', 'reports', 'billing', 'health', 'settings'):
        assert console.get(reverse(f'console-{page}')).status_code == 200, page
    company_page = reverse('console-company', args=[company.pk])
    assert company.name in console.get(company_page).content.decode()
    assert form_post(console, reverse('console-company-moderate', args=[company.pk]), {'action': 'verify'}).status_code == 302
    company.refresh_from_db()
    assert company.status == Company.Status.VERIFIED

    recruit = web_login(owner, 'recruit')
    assert recruit.get(reverse('console-home')).url == reverse('console-login')
    for page in (
        'dashboard', 'jobs', 'job-new', 'pipeline', 'interviews', 'offers', 'hires', 'candidates', 'compare',
        'talent-pool', 'messages', 'company', 'career', 'team', 'settings', 'analytics',
    ):
        assert recruit.get(reverse(f'recruit-{page}')).status_code == 200, page
    published = form_post(recruit, reverse('recruit-job-new'), {
        'title': 'Coordinateur Horizon', 'description': 'Coordinate a growing logistics team.',
        'contract_type': 'cdi', 'location': 'Lyon', 'action': 'publish',
    })
    job = Job.objects.get(company=company)
    assert published.url == reverse('recruit-job-detail', args=[job.pk])

    app_client = candidate_login(candidate)
    assert app_client.get(f'/api/v1/jobs/{job.pk}/').status_code == 200
    cv = app_client.post('/api/v1/me/cvs/generate/', {'template': 'classic', 'headline': 'Logistics coordinator'}, format='json')
    assert cv.status_code == 201, cv.data
    draft = app_client.patch(f'/api/v1/applications/drafts/{job.pk}/', {'cv': cv.data['id']}, format='json')
    assert draft.status_code == 200, draft.data
    submitted = app_client.post('/api/v1/applications/', {'job_id': str(job.pk)}, format='json')
    assert submitted.status_code == 201, submitted.data
    app_id = submitted.data['id']

    assert 'Morgan' in recruit.get(reverse('recruit-pipeline')).content.decode()
    moved = form_post(recruit, reverse('recruit-application-stage', args=[app_id]), {'stage': 'screening'})
    assert moved.status_code == 302
    assert app_client.get(f'/api/v1/applications/{app_id}/').data['status'] == 'in_review'

    thread = submitted.data['conversation_id']
    reply = 'Can you tell me more about the logistics team?'
    sent = app_client.post(f'/api/v1/conversations/{thread}/messages/', {'body': reply}, format='json')
    assert sent.status_code == 201, sent.data
    inbox = reverse('recruit-messages')
    assert reply in recruit.get(inbox, {'c': thread}).content.decode()
    answer = 'You would work with four coordinators.'
    assert form_post(recruit, reverse('recruit-message-send', args=[thread]), {'body': answer}).status_code == 302
    messages = app_client.get(f'/api/v1/conversations/{thread}/messages/')
    assert any(message['body'] == answer for message in messages.data)

    scheduled = form_post(recruit, reverse('recruit-interview-schedule'), {
        'application': app_id, 'starts_at': (timezone.now() + timedelta(days=3)).isoformat(),
        'mode': 'video', 'video_url': 'https://example.test/meeting', 'title': 'Horizon interview',
    })
    assert scheduled.status_code == 302
    interviews = app_client.get('/api/v1/interviews/')
    assert interviews.status_code == 200
    entries = interviews.data if isinstance(interviews.data, list) else interviews.data['results']
    interview = next(entry for entry in entries if entry['title'] == 'Horizon interview')
    confirmation = app_client.post(f"/api/v1/interviews/{interview['id']}/confirm/", {}, format='json')
    assert confirmation.status_code == 200, confirmation.data
    assert confirmation.data['status'] == 'confirmed'

    offered = form_post(recruit, reverse('recruit-offer-create'), {
        'application': app_id, 'job_title': job.title, 'contract_type': 'cdi',
        'salary': '45000', 'action': 'send',
    })
    assert offered.status_code == 302
    offers = app_client.get(reverse('offers'))
    assert offers.status_code == 200
    offer = next(entry for entry in offers.data if entry['job_title'] == job.title)
    accepted = app_client.post(reverse('offer-respond', args=[offer['id']]), {'accept': True}, format='json')
    assert accepted.status_code == 200, accepted.data
    assert accepted.data['status'] == 'accepted'
    assert 'Morgan' in recruit.get(reverse('recruit-hires')).content.decode()

    other = make_user(email='other@example.test', role=User.Role.RECRUITER, email_verified_at=timezone.now())
    create_company_for_owner(other, 'Separate Company')
    other_team = web_login(other, 'recruit')
    assert other_team.get(reverse('recruit-application', args=[app_id])).status_code == 404


@pytest.mark.parametrize('role', Membership.Role.values)
def test_company_role_team_page_and_management_control(make_user, role):
    owner = make_user(email='owner@example.test', role=User.Role.RECRUITER, email_verified_at=timezone.now())
    company = create_company_for_owner(owner, 'Atelier Horizon')
    user = owner
    if role != Membership.Role.OWNER:
        user = make_user(email='member@example.test', role=User.Role.RECRUITER, email_verified_at=timezone.now())
        Membership.objects.create(company=company, user=user, role=role)
    response = web_login(user, 'recruit').get(reverse('recruit-team'))
    assert response.status_code == 200
    assert response.context['company'] == company
    assert response.context['can_manage'] == (role in (Membership.Role.OWNER, Membership.Role.ADMIN))
