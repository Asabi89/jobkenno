"""Profil candidat de bout en bout via l'API (PostgreSQL) : profil, préférences, parcours, compétences, CV, lecture
de CV avec relecture, CV générés, partage, lettres, RGPD, accès."""
import io

import pytest
from django.core import mail
from reportlab.pdfgen import canvas
from rest_framework.test import APIClient

from kenno.catalog.models import City, Domain, Occupation, OccupationSkill, Skill, SkillAlias
from kenno.candidates.models import CV, CVExtraction, CandidateProfile

pytestmark = pytest.mark.django_db(transaction=True)


@pytest.fixture
def ref():
    """Petit référentiel réel (extraits du ROME et de geo.api.gouv.fr)."""
    lyon = City.objects.create(insee='69123', name='Lyon', department='69', postal_codes=['69003'],
                               latitude=45.758, longitude=4.8351, population=519127)
    dom = Domain.objects.create(code='rome-m', label="Support à l'entreprise")
    occ = Occupation.objects.create(code='M1213', label='Assistant / Assistante comptable', domain=dom)
    excel = Skill.objects.create(name='Microsoft Excel', kind='tool')
    SkillAlias.objects.create(skill=excel, label='Excel')
    sage = Skill.objects.create(name='Progiciel de gestion Sage', kind='tool')
    SkillAlias.objects.create(skill=sage, label='Sage')
    pcg = Skill.objects.create(name='Plan comptable général', kind='business')
    Skill.objects.create(name='Anglais', kind='language')
    OccupationSkill.objects.create(occupation=occ, skill=pcg, label='Plan comptable général', kind='knowledge', core=True)
    OccupationSkill.objects.create(occupation=occ, skill=sage, label='Progiciel de gestion Sage', kind='knowledge')
    return {'lyon': lyon, 'occ': occ, 'excel': excel, 'sage': sage, 'pcg': pcg}


@pytest.fixture
def cand(auth):
    api, user = auth(email='camille@example.test', first_name='Camille', last_name='Durand')
    return api, user


def cv_pdf():
    buf = io.BytesIO()
    p = canvas.Canvas(buf)
    y = 800
    for line in ['Camille Durand', 'Assistante comptable', 'camille.durand@mail.fr  06 12 34 56 78  Lyon',
                 'EXPERIENCE PROFESSIONNELLE', 'Sept. 2021 - Aujourd hui',
                 'Assistante comptable - Cabinet Fiducial - Lyon',
                 'Saisie des factures, rapprochements bancaires, declarations de TVA, preparation des bilans',
                 '09/2019 - 08/2021', 'Aide-comptable (alternance) - Groupe SEB - Ecully',
                 'FORMATION', '2017 - 2019', 'BTS Comptabilite et Gestion - Lycee La Martiniere - Lyon',
                 'COMPETENCES', 'Sage 100, Cegid, Excel, TVA, Paie', 'LANGUES', 'Anglais B2']:
        p.drawString(50, y, line)
        y -= 22
    p.save()
    buf.seek(0)
    buf.name = 'cv_camille.pdf'
    return buf


def test_only_candidates(auth):
    api, _ = auth(email='rh@example.test', role='recruiter')
    assert api.get('/api/v1/me/profile/').status_code == 403


def test_profile_and_preferences(cand, ref):
    api, user = cand
    r = api.get('/api/v1/me/profile/')
    assert r.status_code == 200 and r.data['completion'] == 0 and r.data['onboarding_done'] is False
    r = api.patch('/api/v1/me/profile/', {'headline': 'Assistante comptable', 'city': '69123',
                                         'summary': 'Rigoureuse'}, format='json')
    assert r.status_code == 200 and r.data['city']['name'] == 'Lyon'
    assert api.patch('/api/v1/me/profile/', {'city': '00000'}, format='json').status_code == 400
    assert api.patch('/api/v1/me/profile/', {'couleur': 'bleu'}, format='json').status_code == 400
    r = api.patch('/api/v1/me/preferences/', {'objectives': ['cdi'], 'occupations': ['M1213'], 'city': '69123',
                                             'radius_km': 25, 'contract_types': ['cdi', 'cdd'],
                                             'work_modes': ['hybrid'], 'salary_min': 30000}, format='json')
    assert r.status_code == 200, r.data
    assert r.data['occupations'] == [{'code': 'M1213', 'label': 'Assistant / Assistante comptable'}]
    assert api.patch('/api/v1/me/preferences/', {'occupations': ['XXXXX']}, format='json').status_code == 400
    assert api.patch('/api/v1/me/preferences/', {'contract_types': ['cdi-bis']}, format='json').status_code == 400
    r = api.post('/api/v1/me/onboarding/', {}, format='json')
    assert r.data['onboarding_done'] is True


def test_location_fields_persist_without_geocoding(cand, settings):
    api, _ = cand
    settings.GOOGLE_PLACES_API_KEY = ''
    countries = api.get('/api/v1/catalog/countries/').data
    assert {'code': 'BJ', 'label': 'Bénin'} in countries
    assert api.get('/api/v1/catalog/cities/suggestions/', {'country': 'BJ', 'q': 'Cotonou'}).status_code == 503

    profile_url = '/api/v1/me/profile/'
    preferences_url = '/api/v1/me/preferences/'
    profile = {'city': None, 'address': 'Cotonou', 'country': 'bj', 'postal_code': '01 BP 123'}
    preferences = {'city': None, 'city_text': 'Cotonou', 'country': 'BJ'}
    assert api.patch(profile_url, profile, format='json').status_code == 200
    assert api.patch(preferences_url, preferences, format='json').status_code == 200
    saved = api.get(profile_url).data
    assert (saved['address'], saved['country'], saved['postal_code'], saved['city']) == (
        'Cotonou', 'BJ', '01 BP 123', None,
    )
    saved = api.get(preferences_url).data
    assert (saved['city_text'], saved['country'], saved['city']) == ('Cotonou', 'BJ', None)
    assert api.patch(profile_url, {'country': 'ZZ'}, format='json').status_code == 400


def test_experiences_validation_and_reorder(cand, ref):
    api, _ = cand
    bad = api.post('/api/v1/me/experiences/', {'title': 'Comptable', 'start': '2022-01', 'end': '2021-01'},
                   format='json')
    assert 'end' in bad.data['fields']
    missing_end = api.post('/api/v1/me/experiences/', {'title': 'Comptable', 'start': '2022-01'}, format='json')
    assert 'end' in missing_end.data['fields']
    a = api.post('/api/v1/me/experiences/', {'title': 'Assistante comptable', 'company': 'Fiducial',
                                            'start': '2021-09', 'current': True, 'occupation': 'M1213',
                                            'skills': [str(ref['excel'].id)]}, format='json')
    assert a.status_code == 201, a.data
    assert a.data['end'] is None and a.data['skills'][0]['name'] == 'Microsoft Excel'
    b = api.post('/api/v1/me/experiences/', {'title': 'Aide-comptable', 'start': '2019-09', 'end': '2021-08'},
                 format='json').data
    r = api.post('/api/v1/me/experiences/reorder/', {'ids': [b['id'], a.data['id']]}, format='json')
    assert r.status_code == 204
    assert [e['id'] for e in api.get('/api/v1/me/experiences/').data['results']] == [b['id'], a.data['id']]
    hidden = api.patch(f"/api/v1/me/experiences/{b['id']}/", {'hidden': True}, format='json')
    assert hidden.data['hidden'] is True


def test_skills_reference_dedupe_and_suggestions(cand, ref):
    api, _ = cand
    r = api.post('/api/v1/me/skills/', {'name': 'excel', 'level': 3}, format='json')
    assert r.status_code == 201 and r.data['name'] == 'Microsoft Excel' and r.data['kind'] == 'tool'
    assert api.post('/api/v1/me/skills/', {'name': 'Excel'}, format='json').status_code == 409
    free = api.post('/api/v1/me/skills/', {'name': 'Cegid', 'kind': 'tool'}, format='json')
    assert free.status_code == 201 and free.data['skill_id'] is None
    assert api.patch(f"/api/v1/me/skills/{r.data['id']}/", {'level': 9}, format='json').status_code == 400
    assert api.patch(f"/api/v1/me/skills/{r.data['id']}/", {'name': 'x'}, format='json').status_code == 400
    api.patch('/api/v1/me/preferences/', {'occupations': ['M1213']}, format='json')
    sugg = api.get('/api/v1/me/skills/suggestions/').data
    assert [s['name'] for s in sugg] == ['Plan comptable général', 'Progiciel de gestion Sage']


def test_cv_import_extraction_review_and_confirm(cand, ref):
    api, user = cand
    up = api.post('/api/v1/me/cvs/', {'file': cv_pdf(), 'extract': 'true'}, format='multipart')
    assert up.status_code == 201, up.data
    assert up.data['cv']['is_main'] is True
    ex = api.get(f"/api/v1/me/cv-extractions/{up.data['extraction']['id']}/").data
    assert ex['status'] == 'ready' and ex['method'] == 'heuristic'   # DeepSeek non configuré en test
    result = ex['result']
    assert result['identity']['email'] == 'camille.durand@mail.fr'
    assert [e['company'] for e in result['experiences']] == ['Cabinet Fiducial', 'Groupe SEB']
    assert {'Microsoft Excel', 'Progiciel de gestion Sage'} <= {s['name'] for s in result['skills']}
    assert result['occupation_suggestions'][0]['code'] == 'M1213'
    # L'extraction pré-remplit le profil vide ; la confirmation applique les corrections du candidat.
    assert api.get('/api/v1/me/experiences/').data['count'] == 2
    result['experiences'][1]['title'] = 'Aide-comptable en alternance'   # correction du candidat
    r = api.post(f"/api/v1/me/cv-extractions/{ex['id']}/confirm/",
                 {**{k: result[k] for k in ('identity', 'headline', 'experiences', 'education', 'skills',
                                            'languages')}, 'occupations': ['M1213']}, format='json')
    assert r.status_code == 200, r.data
    titles = [e['title'] for e in api.get('/api/v1/me/experiences/').data['results']]
    assert 'Aide-comptable en alternance' in titles and len(titles) == 2
    assert api.get('/api/v1/me/education/').data['count'] == 1
    user.refresh_from_db()
    assert user.phone == '06 12 34 56 78'   # complété car vide
    assert user.first_name == 'Camille'      # déjà saisi : non écrasé
    again = api.post(f"/api/v1/me/cv-extractions/{ex['id']}/confirm/", {}, format='json')
    assert again.status_code == 409
    assert api.get('/api/v1/me/profile/').data['completion'] > 0


def test_cv_normalization_keeps_a_school_out_of_work_history():
    from kenno.candidates.extraction import normalize_result

    result = normalize_result({
        'experiences': [
            {'title': 'Master informatique', 'company': 'Université Exemple', 'start': '2021-09'},
            {'title': 'Développeuse stagiaire', 'company': 'Université Exemple', 'start': '2022-05'},
        ],
        'education': [
            {'degree': 'Master informatique', 'school': 'Université Exemple', 'start': '2021-09'},
        ],
    })

    assert [entry['title'] for entry in result['experiences']] == ['Développeuse stagiaire']
    assert [entry['degree'] for entry in result['education']] == ['Master informatique']


def test_cv_rules_do_not_infer_work_from_a_formation_or_a_degree_from_a_job():
    from kenno.candidates.extraction import read_with_rules

    education_only = read_with_rules(
        'Camille Test\nFORMATION\nMaster informatique - Université Exemple\n'
        'Septembre 2021 - Juin 2023\nCOMPÉTENCES\nPython et développement web'
    )
    assert education_only['education']
    assert education_only['experiences'] == []

    experience_only = read_with_rules(
        'Camille Test\nEXPÉRIENCE PROFESSIONNELLE\nIngénieure logicielle - Atelier Exemple\n'
        'Mai 2023 - Août 2024\nCOMPÉTENCES\nReact et développement web'
    )
    assert experience_only['experiences']
    assert experience_only['education'] == []


def test_cv_rejects_fake_pdf(cand):
    api, _ = cand
    fake = io.BytesIO(b'GIF89a not a cv')
    fake.name = 'cv.pdf'
    assert api.post('/api/v1/me/cvs/', {'file': fake}, format='multipart').status_code == 400


def test_generated_cv_file_share_and_revoke(cand, ref):
    api, _ = cand
    api.post('/api/v1/me/experiences/', {'title': 'Assistante comptable', 'start': '2021-09', 'current': True},
             format='json')
    cv = api.post('/api/v1/me/cvs/generate/', {'template': 'modern', 'headline': 'Assistante comptable'},
                  format='json')
    assert cv.status_code == 201 and cv.data['kind'] == 'generated' and cv.data['file']['format'] == 'PDF'
    link = api.get(f"/api/v1/me/cvs/{cv.data['id']}/file/").data['url']
    got = APIClient().get(link)
    assert got.status_code == 200 and b''.join(got.streaming_content).startswith(b'%PDF')
    share = api.post(f"/api/v1/me/cvs/{cv.data['id']}/share-links/").data
    public = APIClient().get(f"/api/v1/public/cv/{share['token']}/")
    assert public.status_code == 200 and public.data['owner'] == 'Camille'
    assert api.delete(f"/api/v1/me/share-links/{share['token']}/").status_code == 204
    assert APIClient().get(f"/api/v1/public/cv/{share['token']}/").status_code == 410
    dup = api.post(f"/api/v1/me/cvs/{cv.data['id']}/duplicate/")
    assert dup.status_code == 201 and dup.data['is_main'] is False
    api.post(f"/api/v1/me/cvs/{dup.data['id']}/main/")
    mains = [c for c in api.get('/api/v1/me/cvs/').data['results'] if c['is_main']]
    assert [c['id'] for c in mains] == [dup.data['id']]
    assert api.delete(f"/api/v1/me/cvs/{dup.data['id']}/").status_code == 204
    assert [c['is_main'] for c in api.get('/api/v1/me/cvs/').data['results']] == [True]


def test_letters_templates_main_archive(cand):
    api, _ = cand
    templates = APIClient().get('/api/v1/catalog/letter-templates/').data
    assert [t['code'] for t in templates][:2] == ['spontanee', 'alternance']
    letter = api.post('/api/v1/me/letters/from-template/', {'template': 'alternance'}, format='json')
    assert letter.status_code == 201 and letter.data['body'].endswith('Camille Durand')
    own = api.post('/api/v1/me/letters/', {'title': 'Ma lettre', 'body': 'Bonjour'}, format='json').data
    api.post(f"/api/v1/me/letters/{own['id']}/main/")
    api.post(f"/api/v1/me/letters/{letter.data['id']}/main/")
    mains = [l for l in api.get('/api/v1/me/letters/').data['results'] if l['is_main']]
    assert [l['id'] for l in mains] == [letter.data['id']]
    archived = api.post(f"/api/v1/me/letters/{letter.data['id']}/archive/").data
    assert archived['archived'] is True and archived['is_main'] is False
    assert api.get('/api/v1/me/letters/?archived=true').data['count'] == 1
    assert api.patch(f"/api/v1/me/letters/{own['id']}/", {'body': 'Texte modifié'}, format='json').data['body'] \
        == 'Texte modifié'


def test_privacy_export_and_erasure(cand, ref):
    from kenno.accounts import services as account_services
    from kenno.core import privacy
    api, user = cand
    api.post('/api/v1/me/cvs/', {'file': cv_pdf(), 'extract': 'false'}, format='multipart')
    api.patch('/api/v1/me/profile/', {'headline': 'Assistante comptable'}, format='json')
    data = privacy.build_export(user)
    assert data['candidate_profile']['headline'] == 'Assistante comptable' and len(data['candidate_profile']['cvs']) == 1
    stored = CV.objects.get(profile__user=user).file
    path = stored.file.path
    privacy.erase_user(user)
    import os
    assert not CandidateProfile.objects.filter(user=user).exists() and not os.path.exists(path)
    _ = (mail, CVExtraction, account_services)

