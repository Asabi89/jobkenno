"""Parcours candidat ↔ entreprise via l'API (PostgreSQL) : brouillon, envoi avec copie figée, accusé de réception
dans le fil, notifications des deux côtés, relance, retrait, offre externe, entretiens (confirmer, reporter,
annuler, .ics, préparation), offre d'embauche, messagerie, pastilles, fiche entreprise et avis, aide et contact,
outils IA en mode règles."""
from datetime import timedelta

import pytest
from django.core import mail
from django.utils import timezone
from rest_framework.test import APIClient

from kenno.applications import services as app_services
from kenno.applications.models import Application, Interview, Offer, Stage
from kenno.candidates.models import CV, CandidateSkill, CoverLetter
from kenno.catalog.models import City, Skill
from kenno.companies.models import Company
from kenno.companies.services import create_company_for_owner
from kenno.jobs.models import Job, JobQuestion, JobSkill, Provider
from kenno.jobs.search import refresh_search_vectors
from kenno.messaging.models import Message
from kenno.notifications.models import Notification

pytestmark = pytest.mark.django_db(transaction=True)


@pytest.fixture
def world(make_user):
    lyon = City.objects.create(insee='69123', name='Lyon', department='69', postal_codes=['69003'],
                               latitude=45.758, longitude=4.8351, population=519127)
    owner = make_user(email='rh@fiducial.test', first_name='Nadia', last_name='Martin', role='recruiter')
    company = create_company_for_owner(owner, 'Cabinet Fiducial')
    company.status, company.description, company.industry = Company.Status.VERIFIED, 'Expertise comptable.', 'Audit'
    company.save()
    sage = Skill.objects.create(name='Progiciel de gestion Sage', kind='tool')
    job = Job.objects.create(company=company, title='Assistant comptable', status=Job.Status.PUBLISHED,
                             apply_method=Job.ApplyMethod.INTERNAL, city=lyon, latitude=lyon.latitude,
                             longitude=lyon.longitude, contract_type='cdi', published_at=timezone.now(),
                             description_text='Saisie comptable, rapprochements bancaires.',
                             missions=['Saisie des factures'])
    JobSkill.objects.create(job=job, skill=sage, label=sage.name)
    question = JobQuestion.objects.create(job=job, label='Disponible en septembre ?', kind='boolean')
    refresh_search_vectors([job.pk])
    candidate = make_user(email='camille@example.test', first_name='Camille', last_name='Durand')
    api = APIClient()
    api.force_authenticate(candidate)
    rh = APIClient()
    rh.force_authenticate(owner)
    return {'lyon': lyon, 'owner': owner, 'company': company, 'job': job, 'question': question,
            'candidate': candidate, 'api': api, 'rh': rh, 'sage': sage}


def make_cv(api):
    r = api.post('/api/v1/me/cvs/generate/', {'template': 'classic', 'headline': 'Assistante comptable'},
                 format='json')
    assert r.status_code == 201
    return r.data['id']


def apply(world):
    api, job = world['api'], world['job']
    cv_id = make_cv(api)
    r = api.patch(f'/api/v1/applications/drafts/{job.pk}/', {
        'cv': cv_id, 'letter_text': 'Madame, Monsieur, …', 'answers': {str(world['question'].pk): True}},
        format='json')
    assert r.status_code == 200, r.data
    r = api.post('/api/v1/applications/', {'job_id': str(job.pk)}, format='json')
    assert r.status_code == 201, r.data
    return r.data


# ------------------------------------------------------------------ envoi
def test_submit_freezes_documents_and_notifies_both_sides(world):
    api, job = world['api'], world['job']
    cv_id = make_cv(api)
    api.patch(f'/api/v1/applications/drafts/{job.pk}/', {'cv': cv_id}, format='json')
    # Question obligatoire non répondue : refus explicite.
    r = api.post('/api/v1/applications/', {'job_id': str(job.pk)}, format='json')
    assert r.status_code == 400 and 'answers' in r.data['fields']
    mail.outbox.clear()
    data = apply(world)
    assert data['status'] == 'sent' and data['cv']['url'] and data['answers'][0]['answer'] is True
    assert [e['kind'] for e in data['events']] == ['submitted']
    # La candidature garde son CV même si le candidat supprime le sien.
    api.delete(f'/api/v1/me/cvs/{cv_id}/')
    assert api.get(f"/api/v1/applications/{data['id']}/").data['cv']['url']
    # Accusé de réception automatique de l'entreprise dans le fil.
    conv = api.get(f"/api/v1/conversations/{data['conversation_id']}/messages/").data
    assert conv[0]['kind'] == 'auto_reply' and 'Camille' in conv[0]['body'] and 'Assistant comptable' in conv[0]['body']
    # Recruteur notifié (in-app + e-mail), candidat reçoit sa confirmation.
    assert Notification.objects.filter(user=world['owner'], type='application').count() == 1
    subjects = [m.subject for m in mail.outbox]
    assert 'Nouvelle candidature : Assistant comptable' in subjects
    assert 'Candidature envoyée : Assistant comptable' in subjects
    # Pas de doublon, brouillon consommé.
    assert api.post('/api/v1/applications/', {'job_id': str(job.pk)}, format='json').status_code in (400, 409)
    assert api.get('/api/v1/applications/drafts/').data['count'] == 0
    assert api.get('/api/v1/applications/').data['counts'] == {'sent': 1}


def test_relaunch_once_a_week_and_withdraw(world):
    api = world['api']
    data = apply(world)
    url = f"/api/v1/applications/{data['id']}"
    assert api.post(f'{url}/relaunch/', {}, format='json').status_code == 409
    Application.objects.filter(pk=data['id']).update(submitted_at=timezone.now() - timedelta(days=8))
    r = api.post(f'{url}/relaunch/', {'message': 'Toujours très motivée.'}, format='json')
    assert r.status_code == 200 and r.data['can_relaunch'] is False
    assert api.post(f'{url}/relaunch/', {}, format='json').status_code == 409
    assert Message.objects.filter(body='Toujours très motivée.', side='candidate').exists()
    r = api.post(f'{url}/withdraw/', {'reason': 'Poste pourvu ailleurs'}, format='json')
    assert r.status_code == 200 and r.data['status'] == 'withdrawn'
    assert Notification.objects.filter(user=world['owner'], title='Candidature retirée').exists()
    # Une candidature retirée permet de repostuler.
    assert apply(world)['status'] == 'sent'


def test_external_application_flow(world):
    api = world['api']
    provider, _ = Provider.objects.update_or_create(code='remotive', defaults={'name': 'Remotive', 'family': 'remote'})
    ext = Job.objects.create(provider=provider, external_id='x1', title='Comptable', external_company_name='Alpha',
                             status=Job.Status.PUBLISHED, apply_method=Job.ApplyMethod.EXTERNAL,
                             apply_url='https://alpha.example/apply', published_at=timezone.now())
    r = api.post('/api/v1/applications/external/', {'job_id': str(ext.pk)}, format='json')
    assert r.status_code == 201 and r.data['status'] == 'to_finalize'
    assert r.data['apply_url'] == 'https://alpha.example/apply'
    assert api.post('/api/v1/applications/external/', {'job_id': str(ext.pk)}, format='json').status_code == 200
    r = api.post(f"/api/v1/applications/{r.data['id']}/confirm/")
    assert r.data['status'] == 'sent'
    # Une offre externe ne se postule pas via Kenno.
    assert api.post('/api/v1/applications/', {'job_id': str(ext.pk)}, format='json').status_code == 400


def test_stage_changes_reach_candidate_but_not_internal_events(world):
    data = apply(world)
    app = Application.objects.get(pk=data['id'])
    app_services.mark_viewed(app, world['owner'])
    app_services.set_stage(app, Stage.SCREENING, actor=world['owner'])
    detail = world['api'].get(f"/api/v1/applications/{data['id']}/").data
    assert detail['status'] == 'in_review'
    kinds = [e['kind'] for e in detail['events']]
    assert 'viewed' in kinds and 'status_changed' in kinds and 'stage_changed' not in kinds
    titles = list(Notification.objects.filter(user=world['candidate']).values_list('title', flat=True))
    assert 'Candidature consultée' in titles and 'En cours d’étude' in titles


# ------------------------------------------------------------------ entretiens et offre
def test_interview_actions_and_offer(world):
    api = world['api']
    app = Application.objects.get(pk=apply(world)['id'])
    interview = Interview.objects.create(application=app, scheduled_by=world['owner'], mode='video',
                                         video_url='https://meet.example/abc',
                                         starts_at=timezone.now() + timedelta(days=3))
    assert api.get('/api/v1/me/badges/').data['interviews'] == 1
    assert api.get('/api/v1/interviews/', {'when': 'upcoming'}).data[0]['id'] == str(interview.pk)
    assert api.post(f'/api/v1/interviews/{interview.pk}/confirm/').data['status'] == 'confirmed'
    ics = api.get(f'/api/v1/interviews/{interview.pk}/ics/')
    assert ics['Content-Type'].startswith('text/calendar') and b'BEGIN:VEVENT' in ics.content
    start = (timezone.now() + timedelta(days=5)).replace(microsecond=0)
    r = api.post(f'/api/v1/interviews/{interview.pk}/reschedule/', {
        'note': 'Empêchement', 'slots': [{'start': start.isoformat(), 'end': (start + timedelta(hours=2)).isoformat()}]},
        format='json')
    assert r.status_code == 200 and r.data['status'] == 'reschedule_requested' and len(r.data['reschedule_slots']) == 1
    prep = api.get(f'/api/v1/interviews/{interview.pk}/prep/').data
    assert prep['method'] == 'rules' and prep['likely_questions'] and prep['company']['name'] == 'Cabinet Fiducial'
    assert api.post(f'/api/v1/interviews/{interview.pk}/cancel/', {'reason': ''}, format='json').status_code == 400
    assert api.post(f'/api/v1/interviews/{interview.pk}/cancel/', {'reason': 'Maladie'},
                    format='json').data['status'] == 'cancelled'
    assert Notification.objects.filter(user=world['owner'], title='Entretien annulé par le candidat').exists()

    offer = Offer.objects.create(application=app, job_title='Assistant comptable', contract_type='cdi',
                                 salary=32000, status=Offer.Status.SENT, sent_at=timezone.now(),
                                 deadline=timezone.localdate() + timedelta(days=7))
    assert api.get('/api/v1/me/badges/').data['offers'] == 1
    r = api.post(f'/api/v1/offers/{offer.pk}/respond/', {'accept': True, 'note': 'Ravie !'}, format='json')
    assert r.data['status'] == 'accepted'
    app.refresh_from_db()
    assert app.status == 'hired' and app.stage == 'hired' and app.hired_at
    assert api.post(f'/api/v1/offers/{offer.pk}/respond/', {'accept': False}, format='json').status_code == 409


# ------------------------------------------------------------------ messagerie et notifications
def test_messaging_unread_badges_and_report(world):
    api = world['api']
    data = apply(world)
    conv_id = data['conversation_id']
    from kenno.messaging import services as messaging
    from kenno.messaging.models import Conversation
    conv = Conversation.objects.get(pk=conv_id)
    api.post(f'/api/v1/conversations/{conv_id}/read/')
    messaging.post(conv, 'recruiter', 'Bonjour Camille, êtes-vous disponible jeudi ?', author=world['owner'])
    assert api.get('/api/v1/me/badges/').data['messages'] == 1
    assert api.get('/api/v1/conversations/').data['results'][0]['unread'] is True
    msgs = api.get(f'/api/v1/conversations/{conv_id}/messages/').data
    assert msgs[-1]['author_name'] == 'Nadia Martin' and msgs[-1]['mine'] is False
    assert api.get('/api/v1/me/badges/').data['messages'] == 0
    r = api.post(f'/api/v1/conversations/{conv_id}/messages/', {'body': 'Oui, jeudi me convient.'}, format='json')
    assert r.status_code == 201 and r.data['mine'] is True
    assert Notification.objects.filter(user=world['owner'], type='message').exists()
    assert api.post(f'/api/v1/conversations/{conv_id}/messages/', {'body': '  '}, format='json').status_code == 400
    assert api.patch(f'/api/v1/conversations/{conv_id}/', {'archived': True}, format='json').data['archived']
    assert api.get('/api/v1/conversations/').data['count'] == 0
    r = api.post(f'/api/v1/conversations/{conv_id}/report/', {'reason': 'spam', 'block': True}, format='json')
    assert r.status_code == 201
    assert api.post(f'/api/v1/conversations/{conv_id}/messages/', {'body': 'test'}, format='json').status_code == 403
    # Notifications : flux, filtre, tout marquer lu.
    notes = api.get('/api/v1/notifications/', {'unread': 'true'}).data
    assert notes['count'] >= 1
    assert api.post('/api/v1/notifications/read/', {}, format='json').data['updated'] == notes['count']
    assert api.get('/api/v1/me/badges/').data['notifications'] == 0


def test_notifications_respect_settings(world):
    world['candidate'].settings.notifications['application'] = {'in_app': False, 'push': False, 'email': False}
    world['candidate'].settings.save()
    mail.outbox.clear()
    apply(world)
    assert not Notification.objects.filter(user=world['candidate']).exists()
    assert all('Candidature envoyée' not in m.subject for m in mail.outbox)


# ------------------------------------------------------------------ entreprise et avis
def test_company_page_and_reviews(world, make_user):
    api, slug = world['api'], world['company'].slug
    page = APIClient().get(f'/api/v1/companies/{slug}/').data
    assert page['name'] == 'Cabinet Fiducial' and page['open_jobs'] == 1 and page['rating'] is None
    assert APIClient().get(f'/api/v1/companies/{slug}/jobs/').data['count'] == 1
    apply(world)
    r = api.post(f'/api/v1/companies/{slug}/reviews/', {'stars': 4, 'title': 'Accueil top', 'body': 'Process clair.'},
                 format='json')
    assert r.status_code == 201 and r.data['verified_applicant'] is True and r.data['author_name'] == 'Camille D.'
    assert api.post(f'/api/v1/companies/{slug}/reviews/', {'stars': 5}, format='json').status_code == 409
    assert api.patch(f'/api/v1/companies/{slug}/reviews/mine/', {'stars': 2}, format='json').data['stars'] == 2
    page = api.get(f'/api/v1/companies/{slug}/').data
    assert page['rating'] == 2.0 and page['reviews_count'] == 1 and page['stars_breakdown']['2'] == 1
    assert api.post(f'/api/v1/companies/{slug}/reviews/', {'stars': 9}, format='json').status_code in (400, 409)
    # Entreprise non vérifiée : invisible.
    pending = create_company_for_owner(make_user(email='x@y.test', role='recruiter'), 'En attente')
    assert APIClient().get(f'/api/v1/companies/{pending.slug}/').status_code == 404


# ------------------------------------------------------------------ outils IA (sans clé : règles)
def test_targeted_cv_and_adapted_letter_without_ai(world):
    api, job = world['api'], world['job']
    from kenno.candidates.services import profile_of
    profile = profile_of(world['candidate'])
    profile.summary = 'Assistante comptable, 3 ans en cabinet.'
    profile.save()
    CandidateSkill.objects.create(profile=profile, name='Microsoft Excel', kind='tool')
    CandidateSkill.objects.create(profile=profile, skill=world['sage'], name=world['sage'].name, kind='tool')
    proposal = api.post('/api/v1/me/cvs/targeted/', {'job_id': str(job.pk)}, format='json').data
    assert proposal['method'] == 'rules'
    assert proposal['featured_skills'][0] == 'Progiciel de gestion Sage'      # demandée par l'offre : en tête
    assert proposal['summary'] == profile.summary
    r = api.post('/api/v1/me/cvs/generate/', {'template': 'modern', 'job_id': str(job.pk),
                                               'headline': proposal['headline'], 'summary': 'Accroche relue.',
                                               'featured_skills': proposal['featured_skills']}, format='json')
    assert r.status_code == 201 and r.data['kind'] == 'targeted' and r.data['target_job']['title'] == job.title
    assert CV.objects.get(pk=r.data['id']).summary == 'Accroche relue.'
    base = 'Madame, Monsieur, je souhaite rejoindre {entreprise} comme {poste}.'
    letter = api.post('/api/v1/me/letters/adapt/', {'job_id': str(job.pk), 'text': base}, format='json').data
    assert letter['method'] == 'rules'
    assert letter['body'] == 'Madame, Monsieur, je souhaite rejoindre Cabinet Fiducial comme Assistant comptable.'
    saved = api.post('/api/v1/me/letters/', {'title': letter['title'], 'body': letter['body'],
                                             'target_job_id': str(job.pk)}, format='json')
    assert saved.status_code == 201 and saved.data['kind'] == 'adapted'
    assert CoverLetter.objects.get(pk=saved.data['id']).target_job_id == job.pk


# ------------------------------------------------------------------ aide et légal
def test_faq_legal_and_contact(world):
    anon = APIClient()
    faq = anon.get('/api/v1/support/faq/', {'q': 'score'}).data
    assert faq and 'match' in faq[0]['question']
    legal = anon.get('/api/v1/support/legal/conditions/').data
    assert legal['version'] == '1.0' and legal['sections'][0]['title'] == 'Présentation de Kenno'
    assert anon.get('/api/v1/support/legal/inconnu/').status_code == 404
    mail.outbox.clear()
    r = anon.post('/api/v1/support/tickets/', {'name': 'Léa Petit', 'email': 'lea@example.test', 'topic': 'bug',
                                               'message': 'Je ne reçois pas le code de vérification.'}, format='json')
    assert r.status_code == 201 and r.data['reference'].startswith('K-')
    assert len(mail.outbox) == 2      # équipe support + accusé de réception
    assert anon.post('/api/v1/support/tickets/', {'name': 'x', 'email': 'pas-un-email', 'topic': 'bug',
                                                  'message': 'trop court'}, format='json').status_code == 400
    api = world['api']
    assert api.get('/api/v1/support/legal/conditions/').data['accepted'] is False
    assert api.post('/api/v1/support/legal/conditions/accept/').status_code == 204
    assert api.get('/api/v1/support/legal/conditions/').data['accepted'] is True
