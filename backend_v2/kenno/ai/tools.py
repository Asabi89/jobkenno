"""
Outils IA du candidat : CV ciblé, lettre adaptée à une offre, fiche de préparation d'entretien.

Règles communes :
- toujours une PROPOSITION renvoyée à l'écran, modifiable, jamais enregistrée ni envoyée sans le candidat ;
- l'IA ne reçoit que des données vérifiées (profil, offre, entreprise) et a l'interdiction d'inventer
  (expériences, diplômes, chiffres) ; les compétences proposées sont refiltrées sur celles du candidat ;
- sans DeepSeek (clé absente, quota, panne), une version par règles construite sur les mêmes données réelles
  est renvoyée, avec `method = "rules"` pour que l'écran puisse le dire.
"""
import logging

from kenno.catalog.models import normalize

from .client import InvalidAIOutput, Prompt, complete_json

logger = logging.getLogger('kenno.ai.tools')

NO_INVENTION = ('N’invente JAMAIS d’expérience, de diplôme, d’employeur, de chiffre ou de compétence absents du '
                'contexte. Écris en français, ton professionnel et naturel.')


def profile_context(profile):
    """Profil vu par l'IA : uniquement ce que le candidat a saisi (expériences masquées exclues)."""
    user = profile.user
    return {
        'prenom': user.first_name, 'titre': profile.headline, 'resume': profile.summary,
        'niveau': profile.experience_level,
        'experiences': [{'poste': e.title, 'entreprise': e.company, 'debut': str(e.start_date)[:7],
                         'fin': 'en cours' if e.current else str(e.end_date or '')[:7],
                         'description': e.description[:800]}
                        for e in profile.experiences.filter(hidden=False).order_by('-start_date')[:8]],
        'formation': [{'diplome': e.degree, 'ecole': e.school, 'domaine': e.field} for e in profile.education.all()[:5]],
        'competences': [s.name for s in profile.skills.all()[:40]],
    }


def job_context(job):
    return {'titre': job.title, 'entreprise': job.company_name, 'lieu': job.location_label,
            'contrat': job.get_contract_type_display() if job.contract_type else '',
            'description': job.description_text[:5000], 'missions': job.missions[:12],
            'profil_recherche': job.requirements[:12], 'competences': [s.label for s in job.skills.all()[:25]]}


def _run(prompt, instruction, user, context, validate):
    try:
        return complete_json(prompt, instruction, user=user, validate=validate, context=context), 'ai'
    except Exception as exc:     # Unavailable, quota, réponse invalide : version par règles
        logger.info('IA indisponible pour %s : %s', prompt.feature, exc)
        return None, 'rules'


def _own_skills(profile, names):
    mine = {normalize(s.name): s.name for s in profile.skills.all()}
    out = []
    for name in names or []:
        key = normalize(str(name))
        if key in mine and mine[key] not in out:
            out.append(mine[key])
    return out


# ------------------------------------------------------------------ CV ciblé
CV_PROMPT = Prompt(feature='targeted_cv', version='tcv-1', temperature=0.3, max_tokens=900, system=(
    'Tu aides un candidat à cibler son CV pour une offre. Réponds en JSON : {"headline": "titre du CV (max 80 '
    'caractères)", "summary": "accroche de 3 à 5 phrases reliant son parcours réel à l’offre", "featured_skills": '
    '["compétences du candidat à mettre en avant, par ordre de pertinence, max 10"], "advice": ["conseils courts '
    'pour améliorer le CV pour cette offre, max 4"]}. ' + NO_INVENTION))


def targeted_cv(profile, job, user):
    from kenno.matching.engine import job_skills, load_candidate, score
    ctx = {'candidat': profile_context(profile), 'offre': job_context(job)}

    def validate(data):
        if not isinstance(data, dict) or not isinstance(data.get('summary', ''), str):
            raise InvalidAIOutput('Objet attendu')
        return data
    data, method = _run(CV_PROMPT, 'Propose le ciblage du CV pour cette offre.', user, ctx, validate)
    match = score(job, load_candidate(user))
    if data is None:
        wanted, _ = job_skills(job)
        wanted_keys = {normalize(label) for _, label in wanted}
        mine = [s.name for s in profile.skills.all()]
        featured = [n for n in mine if normalize(n) in wanted_keys] + [n for n in mine
                                                                      if normalize(n) not in wanted_keys]
        data = {'headline': job.title[:80], 'summary': profile.summary, 'featured_skills': featured[:10],
                'advice': ([f'Compétences demandées absentes de votre profil : {", ".join(match["skills_missing"][:5])}. '
                            'Ajoutez-les si vous les maîtrisez.'] if match['skills_missing'] else [])}
    return {'headline': str(data.get('headline') or job.title)[:160], 'summary': str(data.get('summary') or '')[:2000],
            'featured_skills': _own_skills(profile, data.get('featured_skills'))[:10],
            'advice': [str(a)[:300] for a in (data.get('advice') or [])][:4], 'match': {
                'score': match['score'], 'skills_missing': match['skills_missing']}, 'method': method}


# ------------------------------------------------------------------ lettre adaptée
LETTER_PROMPT = Prompt(feature='letter_adapt', version='la-1', temperature=0.4, max_tokens=1400, system=(
    'Tu adaptes la lettre de motivation d’un candidat à une offre précise. Garde sa voix et ses faits ; relie son '
    'parcours réel aux missions et compétences de l’offre ; 250 à 380 mots ; formule d’appel et de politesse. '
    'Réponds en JSON : {"title": "titre court", "body": "texte de la lettre"}. ' + NO_INVENTION))


def adapt_letter(profile, job, base_text, user):
    ctx = {'candidat': profile_context(profile), 'offre': job_context(job), 'lettre_de_depart': base_text[:6000]}

    def validate(data):
        if not isinstance(data, dict) or len(str(data.get('body', ''))) < 200:
            raise InvalidAIOutput('Lettre trop courte')
        return data
    data, method = _run(LETTER_PROMPT, 'Adapte la lettre à cette offre.', user, ctx, validate)
    if data is None:
        # Sans IA : les champs du modèle ({poste}, [entreprise]…) sont remplis avec l'offre, le reste est inchangé.
        from types import SimpleNamespace

        from kenno.candidates.services import render_template
        body = render_template(SimpleNamespace(body=base_text), profile, job)
        for placeholder, value in (('[poste]', job.title), ('[entreprise]', job.company_name)):
            body = body.replace(placeholder, value)
        data = {'title': f'Lettre — {job.title}', 'body': body}
    return {'title': str(data.get('title') or f'Lettre — {job.title}')[:200], 'body': str(data['body']).strip(),
            'method': method}


# ------------------------------------------------------------------ préparation d'entretien
PREP_PROMPT = Prompt(feature='interview_prep', version='ip-1', temperature=0.4, max_tokens=1600, system=(
    'Tu prépares un candidat à un entretien. Réponds en JSON : {"likely_questions": [{"question": "...", "hint": '
    '"comment y répondre à partir de SON parcours"}] (6 à 8), "questions_to_ask": ["questions pertinentes à poser '
    'au recruteur"] (4 à 6), "tips": ["conseils pratiques selon le format de l’entretien"] (3 à 5), '
    '"points_to_highlight": ["éléments réels de son parcours à valoriser"] (3 à 5)}. ' + NO_INVENTION))

MODE_TIPS = {
    'video': ['Testez votre micro, votre caméra et le lien de visio 15 minutes avant.',
              'Choisissez un endroit calme et lumineux, fond neutre.'],
    'phone': ['Mettez-vous au calme, téléphone chargé, avec votre CV et l’offre sous les yeux.'],
    'onsite': ['Repérez le trajet et prévoyez d’arriver 10 minutes en avance.',
               'Ayez une copie de votre CV et de quoi prendre des notes.'],
}


def interview_prep(interview, user):
    app = interview.application
    profile = app.candidate.candidate
    company = app.company
    ctx = {'candidat': profile_context(profile), 'offre': job_context(app.job),
           'entretien': {'format': interview.get_mode_display(), 'duree_minutes': interview.duration_minutes,
                         'consignes': interview.instructions},
           'entreprise': {'nom': company.name, 'secteur': company.industry, 'taille': company.get_size_display()
                          if company.size else '', 'presentation': company.description[:1500]}}

    def validate(data):
        if not isinstance(data, dict) or not isinstance(data.get('likely_questions', []), list):
            raise InvalidAIOutput('Structure inattendue')
        return data
    data, method = _run(PREP_PROMPT, 'Prépare la fiche d’entretien.', user, ctx, validate)
    if data is None:
        from kenno.matching.engine import job_skills
        skills = [label for _, label in job_skills(app.job)[0]][:4]
        data = {
            'likely_questions': [{'question': 'Présentez-vous en quelques minutes.',
                                  'hint': 'Fil conducteur : votre parcours récent puis pourquoi ce poste.'},
                                 {'question': f'Pourquoi souhaitez-vous rejoindre {company.name} ?',
                                  'hint': 'Appuyez-vous sur la présentation de l’entreprise et l’offre.'}]
            + [{'question': f'Pouvez-vous décrire une situation où vous avez utilisé {s} ?',
                'hint': 'Contexte, action, résultat.'} for s in skills],
            'questions_to_ask': ['Comment se compose l’équipe que je rejoindrais ?',
                                 'À quoi ressembleraient mes premières semaines ?',
                                 'Quelles sont les prochaines étapes du recrutement ?'],
            'tips': [],
            'points_to_highlight': [f'{e.title} — {e.company}' for e in
                                    profile.experiences.filter(hidden=False).order_by('-start_date')[:3]],
        }
    tips = [str(t)[:300] for t in data.get('tips') or []][:5] or MODE_TIPS.get(interview.mode, [])
    return {
        'likely_questions': [{'question': str(q.get('question', ''))[:300], 'hint': str(q.get('hint', ''))[:400]}
                             for q in data.get('likely_questions', []) if isinstance(q, dict)][:8],
        'questions_to_ask': [str(q)[:300] for q in data.get('questions_to_ask') or []][:6],
        'tips': tips,
        'points_to_highlight': [str(p)[:300] for p in data.get('points_to_highlight') or []][:5],
        'company': {'name': company.name, 'industry': company.industry, 'website': company.website,
                    'description': company.description[:1500]},
        'method': method,
    }


# ------------------------------------------------------------------ fiche de poste (recruteur)
JOB_DESCRIPTION_PROMPT = Prompt(feature='job_description', version='jd-1', temperature=0.5, max_tokens=1400, system=(
    'Tu aides un recruteur à rédiger une offre d’emploi attractive et claire. À partir de l’intitulé, du type de '
    'contrat, du lieu et de l’entreprise fournis, rédige une fiche de poste. Réponds en JSON : {"summary": "accroche '
    'de 1 à 2 phrases (max 300 caractères)", "description": "présentation du poste en 2 à 3 paragraphes", "missions": '
    '["5 à 7 missions concrètes"], "requirements": ["4 à 6 éléments de profil recherché"], "suggested_skills": '
    '["6 à 10 compétences clés pour le matching"]}. N’invente pas d’avantages, de salaire ni de chiffres précis sur '
    'l’entreprise s’ils ne sont pas fournis. Écris en français, ton professionnel et engageant.'))


def generate_job_description(*, title, contract='', location='', company=None, user=None):
    """Propose une fiche de poste (modifiable, jamais publiée sans le recruteur). Repli par règles sans IA."""
    ctx = {'intitule': title, 'contrat': contract, 'lieu': location}
    if company is not None:
        ctx['entreprise'] = {'nom': company.name, 'secteur': company.industry,
                             'presentation': (company.description or '')[:1200]}

    def validate(data):
        if not isinstance(data, dict) or len(str(data.get('description', ''))) < 60:
            raise InvalidAIOutput('Description trop courte')
        return data

    data, method = _run(JOB_DESCRIPTION_PROMPT, f'Rédige la fiche de poste pour : {title}.', user, ctx, validate)
    if data is None:
        # Sans IA : trame neutre bâtie sur les données fournies, à compléter par le recruteur.
        who = company.name if company is not None else 'Notre entreprise'
        data = {
            'summary': f'{who} recrute un·e {title}'
                       + (f' en {contract}' if contract else '') + (f' à {location}' if location else '') + '.',
            'description': (f'{who} recherche un·e {title} pour renforcer ses équipes. '
                            'Décrivez ici le contexte du poste, l’équipe et les enjeux. '
                            '(Brouillon à compléter — l’assistant IA n’est pas disponible.)'),
            'missions': ['À compléter : mission principale 1', 'À compléter : mission 2', 'À compléter : mission 3'],
            'requirements': ['À compléter : expérience attendue', 'À compléter : compétence clé'],
            'suggested_skills': [],
        }
    return {
        'summary': str(data.get('summary') or '')[:300],
        'description': str(data.get('description') or '').strip(),
        'missions': [str(m)[:300] for m in data.get('missions') or []][:8],
        'requirements': [str(r)[:300] for r in data.get('requirements') or []][:8],
        'suggested_skills': [str(s)[:60] for s in data.get('suggested_skills') or []][:12],
        'method': method,
    }
