"""
Recherche en langage naturel → filtres proposés (« alternance dev web près de Lyon, 1800 € min »).

Toujours une PROPOSITION que l'écran affiche en filtres modifiables, jamais appliquée en silence.
Lecture par règles d'abord (contrats, télétravail, commune, rayon, salaire, niveau) ; DeepSeek, s'il est
configuré, complète le reste (métier, mots-clés). Si l'IA est indisponible, la lecture par règles suffit.
"""
import re

from kenno.catalog.constants import ContractType, ExperienceLevel, WorkMode
from kenno.catalog.models import City, normalize

from .providers.base import normalize_contract, plain

CONTRACT_WORDS = [
    (r'\balternan\w*|apprenti\w*', 'apprenticeship'), (r'\bstages?\b|\bstagiaire|internship', 'internship'),
    (r'\bcdi\b', 'cdi'), (r'\bcdd\b', 'cdd'), (r'\binterim\w*|interimaire', 'temporary'),
    (r'freelance|independant|\bmission\b', 'freelance'), (r'saisonni\w*', 'seasonal'),
    (r'job etudiant|etudiant', 'student_job'),
]
LEVEL_WORDS = [(r'debutant|junior|premier emploi|sans experience', 'junior'), (r'confirme', 'mid'),
               (r'senior|expert', 'senior')]
STOP = {'pres', 'de', 'du', 'des', 'la', 'le', 'les', 'a', 'au', 'aux', 'en', 'et', 'ou', 'sur', 'pour', 'un',
        'une', 'avec', 'min', 'minimum', 'km', 'autour', 'dans', 'rayon', 'poste', 'emploi', 'offre', 'offres',
        'je', 'cherche', 'recherche', 'mois', 'an', 'par', 'brut', 'net', 'euros', 'eur', 'k'}


def _city(text):
    """Commune citée après « à / près de / sur / autour de », sinon tout nom de commune > 20 000 hab."""
    m = re.search(r"(?:a|pres de|sur|autour de|vers|region de|dans)\s+([a-z' -]{3,40})", text)
    candidates = []
    if m:
        words = m.group(1).split()
        candidates += [' '.join(words[:n]) for n in (3, 2, 1)]
    for cand in candidates:
        city = City.objects.filter(key=normalize(cand)).order_by('-population').first()
        if city:
            return city, cand
    for word in re.findall(r"[a-z'-]{4,}", text):
        if word in STOP:
            continue
        city = City.objects.filter(key=normalize(word), population__gte=20000).order_by('-population').first()
        if city:
            return city, word
    return None, ''


def read_with_rules(text):
    t = plain(str(text).replace('€', ' eur '))
    out = {'contract': [], 'work_mode': [], 'experience': [], 'city': None, 'radius_km': None, 'salary_min': None}
    used = []
    for pattern, value in CONTRACT_WORDS:
        if re.search(pattern, t) and value not in out['contract']:
            out['contract'].append(value)
            used.append(pattern)
    if not out['contract'] and normalize_contract(t):
        out['contract'].append(normalize_contract(t))
    if re.search(r'teletravail complet|full remote|100 ?% (remote|teletravail)|\bremote\b|a distance', t):
        out['work_mode'].append('remote')
    elif re.search(r'hybride|teletravail', t):
        out['work_mode'].append('hybrid')
    for pattern, value in LEVEL_WORDS:
        if re.search(pattern, t):
            out['experience'].append(value)
            used.append(pattern)
            break
    m = re.search(r'(\d{1,3})\s*km', t)
    if m:
        out['radius_km'] = min(int(m.group(1)), 200)
    m = re.search(r'(\d[\d .]{0,7}?)\s*(k\b|keur\b|eur\b|euros?\b)', t)
    if m:
        amount = int(re.sub(r'\D', '', m.group(1)))
        if m.group(2) in ('k', 'keur') or amount < 300:
            amount *= 1000
        # Montant mensuel (« 1 800 € ») ramené en brut annuel, comme le filtre salaire.
        out['salary_min'] = amount * 12 if amount < 10000 else amount
    city, city_words = _city(t)
    if city:
        out['city'] = {'insee': city.insee, 'name': city.name, 'department': city.department}
    # Ce qui reste devient la requête texte.
    rest = t
    for pattern in used + [r'\d[\d .]*\s*(k|keur|eur|euros?|km)\b', r'teletravail\w*|remote|hybride|a distance']:
        rest = re.sub(pattern, ' ', rest)
    if city_words:
        rest = rest.replace(city_words, ' ')
    words = [w for w in re.findall(r"[a-z0-9+#'-]+", rest) if w not in STOP and len(w) > 1]
    out['q'] = ' '.join(words)[:120]
    return out


PROMPT = """Tu transformes une recherche d'emploi en français en filtres JSON. Réponds UNIQUEMENT en JSON :
{"q": "métier ou mots-clés (court, sans lieu ni contrat)", "contract": [codes], "work_mode": [codes],
 "experience": [codes], "city": "nom de commune française ou null", "radius_km": entier ou null,
 "salary_min": brut ANNUEL en euros ou null}
Codes contrat : %s. Codes mode : %s. Codes niveau : %s.
N'invente rien : un critère non exprimé reste vide ou null.""" % (
    ', '.join(ContractType.values), ', '.join(WorkMode.values), ', '.join(ExperienceLevel.values))


def read_with_ai(text, user):
    from kenno.ai.client import InvalidAIOutput, Prompt, complete_json

    def validate(data):
        if not isinstance(data, dict):
            raise InvalidAIOutput('Objet attendu')
        return data
    return complete_json(Prompt(feature='search_interpret', version='si-1', system=PROMPT, temperature=0.0,
                                max_tokens=400), text[:300], user=user, validate=validate)


def interpret(text, user=None):
    from kenno.ai import client
    rules = read_with_rules(text)
    method = 'rules'
    if client.available() and user is not None:
        try:
            ai = read_with_ai(text, user)
            method = 'ai'
            rules['q'] = str(ai.get('q') or rules['q'])[:120]
            for key, allowed in (('contract', ContractType.values), ('work_mode', WorkMode.values),
                                 ('experience', ExperienceLevel.values)):
                values = [v for v in (ai.get(key) or []) if v in allowed]
                rules[key] = sorted(set(rules[key]) | set(values))
            if not rules['city'] and ai.get('city'):
                city = City.objects.filter(key=normalize(str(ai['city']))).order_by('-population').first()
                if city:
                    rules['city'] = {'insee': city.insee, 'name': city.name, 'department': city.department}
            for key in ('radius_km', 'salary_min'):
                if rules[key] is None and isinstance(ai.get(key), int) and ai[key] > 0:
                    rules[key] = ai[key]
        except Exception:
            method = 'rules'      # IA indisponible / quota / réponse invalide : la lecture par règles suffit
    rules['method'] = method
    return rules
