"""Offres côté candidat via l'API (PostgreSQL) : recherche plein texte + métiers ROME, rayon, doublons, entreprises
masquées, signalement, favoris, matching explicable, recommandations, alertes, recherche en langage naturel."""
from datetime import timedelta

import pytest
from django.core import mail
from django.utils import timezone
from rest_framework.test import APIClient

from kenno.candidates.models import CandidateProfile, CandidateSkill, CareerPreferences
from kenno.catalog.models import City, Domain, Occupation, OccupationSkill, Skill
from kenno.jobs.ingest import fingerprint, link_duplicate
from kenno.jobs.models import Job, JobSkill, Provider
from kenno.jobs.search import refresh_search_vectors
from kenno.matching import services as matching
from kenno.matching.models import SavedSearch

pytestmark = pytest.mark.django_db(transaction=True)


@pytest.fixture
def ref():
    lyon = City.objects.create(insee='69123', name='Lyon', department='69', postal_codes=['69003'],
                               latitude=45.758, longitude=4.8351, population=519127)
    villeurbanne = City.objects.create(insee='69266', name='Villeurbanne', department='69',
                                       postal_codes=['69100'], latitude=45.7719, longitude=4.8902,
                                       population=156928)
    paris = City.objects.create(insee='75056', name='Paris', department='75', postal_codes=['75001'],
                                latitude=48.8566, longitude=2.3522, population=2133111)
    support = Domain.objects.create(code='rome-m', label="Support à l'entreprise")
    sante = Domain.objects.create(code='rome-j', label='Santé')
    compta = Occupation.objects.create(code='M1203', label='Comptable', domain=support)
    aide_compta = Occupation.objects.create(code='M1213', label='Assistant / Assistante comptable', domain=support)
    as_ = Occupation.objects.create(code='J1501', label='Aide-soignant / Aide-soignante', domain=sante)
    sage = Skill.objects.create(name='Progiciel de gestion Sage', kind='tool')
    excel = Skill.objects.create(name='Microsoft Excel', kind='tool')
    pcg = Skill.objects.create(name='Plan comptable général', kind='business')
    OccupationSkill.objects.create(occupation=compta, skill=pcg, label='Plan comptable général', kind='knowledge',
                                   core=True)
    provider, _ = Provider.objects.update_or_create(code='remotive', defaults={
        'name': 'Remotive', 'family': 'remote', 'attribution': 'Offre publiée sur Remotive',
        'attribution_url': 'https://remotive.com'})
    other, _ = Provider.objects.update_or_create(code='arbeitnow', defaults={'name': 'Arbeitnow', 'family': 'remote'})
    return {'lyon': lyon, 'villeurbanne': villeurbanne, 'paris': paris, 'compta': compta,
            'aide_compta': aide_compta, 'as': as_, 'sage': sage, 'excel': excel, 'pcg': pcg,
            'provider': provider, 'other': other}


def make_job(ref, title, city=None, occupation=None, skills=(), provider=None, company='Fiducial', **extra):
    provider = provider or ref['provider']
    job = Job.objects.create(
        provider=provider, external_id=f'{provider.code}-{Job.objects.count() + 1}', title=title,
        external_company_name=company, city=city, latitude=city.latitude if city else None,
        longitude=city.longitude if city else None, country='FR' if city else '', occupation=occupation,
        status=Job.Status.PUBLISHED, published_at=extra.pop('published_at', timezone.now()),
        apply_method=Job.ApplyMethod.EXTERNAL, apply_url='https://example.org/apply',
        description_text=extra.pop('description', title), **extra)
    for skill in skills:
        JobSkill.objects.create(job=job, skill=skill, label=skill.name)
    job.fingerprint = fingerprint(company, title, city.insee if city else '')
    job.save(update_fields=['fingerprint'])
    refresh_search_vectors([job.pk])
    return job


@pytest.fixture
def cand(auth):
    return auth(email='camille@example.test', first_name='Camille', last_name='Durand')


def accountant_profile(user, ref):
    profile, _ = CandidateProfile.objects.get_or_create(user=user)
    profile.city = ref['lyon']
    profile.experience_level = 'junior'
    profile.save()
    prefs, _ = CareerPreferences.objects.get_or_create(profile=profile)
    prefs.city, prefs.radius_km, prefs.contract_types = ref['lyon'], 30, ['cdi']
    prefs.save()
    prefs.occupations.set([ref['compta']])
    for skill in (ref['sage'], ref['excel'], ref['pcg']):
        CandidateSkill.objects.create(profile=profile, skill=skill, name=skill.name)
    return profile


def ids(response):
    return [r['id'] for r in response.json()['results']]


# ------------------------------------------------------------------ recherche
def test_search_full_text_and_rome_synonyms(ref):
    as_job = make_job(ref, 'AS de nuit en EHPAD', ref['lyon'], occupation=ref['as'])
    compta = make_job(ref, 'Comptable fournisseurs H/F', ref['lyon'], occupation=ref['compta'])
    api = APIClient()
    # « aide-soignante » trouve l'offre intitulée « AS » grâce au métier ROME rattaché.
    assert ids(api.get('/api/v1/jobs/', {'q': 'aide-soignante'})) == [str(as_job.pk)]
    # Accents et casse ignorés.
    assert str(compta.pk) in ids(api.get('/api/v1/jobs/', {'q': 'COMPTABLE fournisseur'}))
    body = api.get('/api/v1/jobs/', {'q': 'comptable'}).json()
    assert body['sort'] == 'relevance'
    assert body['results'][0]['source'] == {'code': 'remotive', 'name': 'Remotive',
                                            'attribution': 'Offre publiée sur Remotive',
                                            'url': 'https://remotive.com'}


def test_radius_and_remote(ref):
    near = make_job(ref, 'Comptable', ref['villeurbanne'])
    far = make_job(ref, 'Comptable', ref['paris'], company='Autre')
    remote = make_job(ref, 'Comptable', None, company='Distance', work_mode='remote')
    r = APIClient().get('/api/v1/jobs/', {'city': '69123', 'radius_km': 20, 'sort': 'distance'})
    got = ids(r)
    assert str(near.pk) in got and str(remote.pk) in got and str(far.pk) not in got
    first = r.json()['results'][0]
    assert first['id'] == str(near.pk) and 4 < first['distance_km'] < 6
    assert r.json()['city']['name'] == 'Lyon'


def test_duplicates_hidden_and_detail_serves_canonical(ref):
    original = make_job(ref, 'Comptable', ref['lyon'])
    copy = make_job(ref, 'Comptable', ref['lyon'], provider=ref['other'])
    assert link_duplicate(copy)
    api = APIClient()
    assert ids(api.get('/api/v1/jobs/')) == [str(original.pk)]
    assert api.get(f'/api/v1/jobs/{copy.pk}/').json()['id'] == str(original.pk)


def test_filters_reject_nothing_silently(ref):
    cdi = make_job(ref, 'Comptable', ref['lyon'], contract_type='cdi', salary_min=32000, salary_max=36000,
                   salary_period='year')
    make_job(ref, 'Comptable', ref['lyon'], company='B', contract_type='cdd')
    api = APIClient()
    assert ids(api.get('/api/v1/jobs/', {'contract': 'cdi'})) == [str(cdi.pk)]
    assert ids(api.get('/api/v1/jobs/', {'salary_min': 35000})) == [str(cdi.pk)]
    assert ids(api.get('/api/v1/jobs/', {'salary_min': 40000})) == []


def test_hidden_company_and_reported_jobs_leave_results(cand, ref):
    api, user = cand
    a = make_job(ref, 'Comptable', ref['lyon'], company='Cabinet Alpha')
    b = make_job(ref, 'Comptable', ref['lyon'], company='Cabinet Beta')
    assert api.post('/api/v1/me/company-relations/', {'kind': 'hide', 'external_name': 'cabinet alpha'},
                    format='json').status_code == 201
    assert ids(api.get('/api/v1/jobs/')) == [str(b.pk)]
    r = api.post(f'/api/v1/jobs/{b.pk}/report/', {'reason': 'scam', 'detail': 'Demande de virement'}, format='json')
    assert r.status_code == 201
    assert api.post(f'/api/v1/jobs/{b.pk}/report/', {'reason': 'scam'}, format='json').status_code == 409
    assert Job.objects.get(pk=b.pk).flag == 'reported'
    assert ids(api.get('/api/v1/jobs/')) == []
    assert api.post(f'/api/v1/jobs/{a.pk}/report/', {'reason': 'other'}, format='json').status_code == 400


def test_detail_counts_one_view_per_day(cand, ref):
    api, _ = cand
    job = make_job(ref, 'Comptable', ref['lyon'])
    api.get(f'/api/v1/jobs/{job.pk}/')
    body = api.get(f'/api/v1/jobs/{job.pk}/').json()
    assert Job.objects.get(pk=job.pk).views_count == 1
    assert body['status'] == 'published' and body['reported'] is False
    assert body['match']['score'] >= 0


# ------------------------------------------------------------------ matching et recommandations
def test_match_is_explained(cand, ref):
    api, user = cand
    accountant_profile(user, ref)
    job = make_job(ref, 'Comptable', ref['villeurbanne'], occupation=ref['compta'], skills=[ref['sage']],
                   contract_type='cdi', experience_level='junior')
    m = api.get(f'/api/v1/jobs/{job.pk}/match/').json()
    comps = {c['key']: c for c in m['components']}
    assert comps['occupation']['status'] == 'met'
    assert comps['location']['status'] == 'met'
    assert comps['contract']['status'] == 'met'
    # Salaire absent de l'offre : neutre et dit comme tel, jamais un plein score.
    assert comps['salary']['status'] == 'unknown' and comps['salary']['score'] == 2
    # Moins de 3 compétences citées : complétées par le cœur de métier ROME.
    assert set(m['skills_matched']) == {'Progiciel de gestion Sage', 'Plan comptable général'}
    assert m['level'] == 'excellent' and m['score'] >= 75


def test_recommendations_rank_relevant_jobs_and_respect_dismiss(cand, ref):
    api, user = cand
    r = api.get('/api/v1/jobs/recommended/').json()
    assert r == {'profile_ready': False, 'count': 0, 'results': []}
    accountant_profile(user, ref)
    good = make_job(ref, 'Comptable unique', ref['lyon'], occupation=ref['compta'], skills=[ref['sage'], ref['excel']],
                    contract_type='cdi')
    ok = make_job(ref, 'Assistant comptable', ref['paris'], occupation=ref['aide_compta'], company='X',
                  contract_type='cdi')
    make_job(ref, 'Aide-soignant', ref['lyon'], occupation=ref['as'], company='Y')
    r = api.get('/api/v1/jobs/recommended/').json()
    assert r['profile_ready'] is True
    got = [j['id'] for j in r['results']]
    assert got[0] == str(good.pk) and str(ok.pk) in got and len(got) == 2
    assert r['results'][0]['match']['score'] > r['results'][1]['match']['score']
    assert api.post(f'/api/v1/jobs/{good.pk}/dismiss/').status_code == 204
    assert str(good.pk) not in [j['id'] for j in api.get('/api/v1/jobs/recommended/').json()['results']]
    api.delete(f'/api/v1/jobs/{good.pk}/dismiss/')
    assert api.get('/api/v1/jobs/recommended/').json()['results'][0]['id'] == str(good.pk)


def test_search_sorted_by_match(cand, ref):
    api, user = cand
    accountant_profile(user, ref)
    low = make_job(ref, 'Comptable', ref['paris'], company='Loin', contract_type='cdd')
    high = make_job(ref, 'Comptable', ref['lyon'], occupation=ref['compta'], contract_type='cdi')
    body = api.get('/api/v1/jobs/', {'q': 'comptable', 'sort': 'match'}).json()
    assert [r['id'] for r in body['results']] == [str(high.pk), str(low.pk)]
    assert body['sort'] == 'match'


# ------------------------------------------------------------------ favoris, alertes, historique
def test_saved_jobs(cand, ref, auth):
    api, user = cand
    job = make_job(ref, 'Comptable', ref['lyon'])
    r = api.post('/api/v1/me/saved-jobs/', {'job_id': str(job.pk)}, format='json')
    assert r.status_code == 201 and r.json()['job']['saved'] is True
    assert api.post('/api/v1/me/saved-jobs/', {'job_id': str(job.pk)}, format='json').status_code == 409
    assert ids(api.get('/api/v1/jobs/'))[0] == str(job.pk)
    assert api.get('/api/v1/jobs/').json()['results'][0]['saved'] is True
    saved_id = r.json()['id']
    assert api.patch(f'/api/v1/me/saved-jobs/{saved_id}/', {'archived': True}, format='json').json()['archived']
    assert api.get('/api/v1/me/saved-jobs/', {'archived': 'false'}).json()['count'] == 0
    Job.objects.filter(pk=job.pk).update(status=Job.Status.EXPIRED)
    assert api.get('/api/v1/me/saved-jobs/').json()['results'][0]['job']['available'] is False
    assert api.delete(f'/api/v1/me/saved-jobs/{saved_id}/').status_code == 204
    recruiter = APIClient()
    recruiter.force_authenticate(auth(email='rh@example.test', role='recruiter')[1])
    assert recruiter.get('/api/v1/me/saved-jobs/').status_code == 403


def test_saved_search_alert_sends_only_new_jobs(cand, ref):
    api, user = cand
    make_job(ref, 'Comptable', ref['lyon'])
    r = api.post('/api/v1/me/saved-searches/', {'label': 'Compta Lyon', 'notify': True, 'frequency': 'daily',
                                                 'query': {'q': 'comptable', 'city': '69123'}}, format='json')
    assert r.status_code == 201
    assert api.post('/api/v1/me/saved-searches/', {'label': 'x', 'query': {'foo': 1}},
                    format='json').status_code == 400
    alert = SavedSearch.objects.get(pk=r.json()['id'])
    # Premier passage : aucune ancienne offre envoyée.
    assert matching.run_alert(alert) == 0
    make_job(ref, 'Comptable senior', ref['villeurbanne'], company='Nouvelle')
    mail.outbox.clear()
    alert.refresh_from_db()
    assert matching.run_alert(alert) == 1
    assert len(mail.outbox) == 1 and 'Compta Lyon' in mail.outbox[0].subject
    assert 'Comptable senior' in mail.outbox[0].alternatives[0][0]
    # Nouvelles offres depuis la dernière consultation (badge), remis à zéro par /seen/.
    assert api.get(f'/api/v1/me/saved-searches/{alert.pk}/').json()['new_count'] >= 1
    assert api.post(f'/api/v1/me/saved-searches/{alert.pk}/seen/').json()['new_count'] == 0


def test_alert_respects_email_settings(cand, ref):
    api, user = cand
    user.settings.notifications['job_alert']['email'] = False
    user.settings.save()
    alert = SavedSearch.objects.create(user=user, label='Compta', query={'q': 'comptable'}, notify=True,
                                       last_run_at=timezone.now() - timedelta(days=2))
    make_job(ref, 'Comptable', ref['lyon'])
    mail.outbox.clear()
    assert matching.run_alert(alert) == 1
    assert mail.outbox == []


def test_search_history(cand, ref):
    api, user = cand
    api.get('/api/v1/jobs/', {'q': 'comptable', 'contract': 'cdi'})
    api.get('/api/v1/jobs/', {'q': 'comptable', 'contract': 'cdi'})
    history = api.get('/api/v1/me/search-history/').json()
    assert len(history) == 1 and history[0]['filters'] == {'contract': 'cdi'}
    assert api.get('/api/v1/jobs/popular-searches/').json() == ['comptable']
    assert api.delete('/api/v1/me/search-history/').status_code == 204
    assert api.get('/api/v1/me/search-history/').json() == []


def test_interpret_natural_language(ref):
    r = APIClient().post('/api/v1/jobs/interpret/', {'text': 'Alternance comptable près de Lyon, 1800 € min, 20 km'},
                         format='json').json()
    assert r['contract'] == ['apprenticeship']
    assert r['city']['insee'] == '69123'
    assert r['salary_min'] == 21600 and r['radius_km'] == 20
    assert r['q'] == 'comptable'
    assert r['method'] == 'rules'
