"""
Lecture d'un CV → proposition structurée, relue par le candidat avant tout enregistrement.

1. texte : PDF (pypdf), DOCX (python-docx) ; si le PDF n'a pas de texte (scan) → OCR Tesseract (fra + eng) ;
2. lecture : DeepSeek (schéma strict) si configuré, sinon lecture simple par règles + référentiel ROME ;
3. normalisation commune : dates « AAAA-MM », compétences rattachées au référentiel, métier proposé.

Format du résultat (identique quelle que soit la méthode) :
{
  "identity": {"first_name", "last_name", "email", "phone", "city", "linkedin_url", "website_url"},
  "headline", "summary", "experience_level",
  "experiences": [{"title", "company", "location", "employment_type", "start", "end", "current", "description"}],
  "education": [{"degree", "level", "school", "field", "location", "start", "end", "in_progress"}],
  "skills": [{"name", "kind", "skill_id", "level"}], "languages": [{"name", "skill_id", "level"}],
  "occupation_suggestions": [{"code", "label"}], "warnings": [...]
}
"""
import io
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

from kenno.catalog.constants import EducationLevel, ExperienceLevel, LanguageLevel
from kenno.catalog.models import Skill, normalize
from kenno.catalog.selectors import find_skills_in_text

MIN_TEXT_CHARS = 200

MONTHS = {
    'jan': 1, 'janv': 1, 'janvier': 1, 'january': 1,
    'fev': 2, 'fevr': 2, 'fevrier': 2, 'feb': 2, 'february': 2,
    'mar': 3, 'mars': 3, 'march': 3,
    'avr': 4, 'avril': 4, 'apr': 4, 'april': 4,
    'mai': 5, 'may': 5,
    'juin': 6, 'jun': 6, 'june': 6,
    'juil': 7, 'juillet': 7, 'jul': 7, 'july': 7,
    'aout': 8, 'aug': 8, 'august': 8,
    'sept': 9, 'sep': 9, 'septembre': 9, 'september': 9,
    'oct': 10, 'octobre': 10, 'october': 10,
    'nov': 11, 'novembre': 11, 'november': 11,
    'dec': 12, 'decembre': 12, 'december': 12,
}
PRESENT = r"(?:aujourd['’ ]?hui|present|présent|actuel(?:lement)?|en cours|now|current|ce jour)"


class ExtractionError(Exception):
    pass


# ------------------------------------------------------------------ 1. texte
def _looks_garbled(text):
    """CV graphique/designé (Canva…) : pypdf en sort un texte éclaté — lettres isolées « D A V I D »,
    contenu majoritairement en jetons d'un caractère. Inexploitable par règles comme par IA ; l'OCR du
    rendu visuel donne alors un bien meilleur résultat. Renvoie True quand le texte est inutilisable."""
    tokens = text.split()
    alpha = [t for t in tokens if any(c.isalpha() for c in t)]
    if len(alpha) < 20:
        return True
    singles = sum(1 for t in alpha if len(t) == 1)
    return singles / len(alpha) > 0.4


def extract_text(data: bytes, mime: str):
    """Renvoie (texte, ocr_utilisé)."""
    if mime == 'application/pdf':
        from pypdf import PdfReader
        try:
            reader = PdfReader(io.BytesIO(data))
            text = '\n'.join((page.extract_text() or '') for page in reader.pages[:10])
            if len(text.strip()) < 120:
                alt_pages = []
                for page in reader.pages[:10]:
                    try:
                        alt_pages.append(page.extract_text(extraction_mode='layout') or '')
                    except Exception:
                        alt_pages.append(page.extract_text() or '')
                alt_text = '\n'.join(alt_pages)
                if len(alt_text.strip()) > len(text.strip()):
                    text = alt_text
        except Exception as exc:
            raise ExtractionError('PDF illisible ou protégé.') from exc
        # Texte exploitable seulement s'il est assez long ET non éclaté ; sinon on tente l'OCR du rendu.
        usable = len(text.strip()) >= MIN_TEXT_CHARS and not _looks_garbled(text)
        if usable or not ocr_available():
            return text, False
        return ocr_pdf(data), True
    if mime.endswith('wordprocessingml.document'):
        import docx
        try:
            doc = docx.Document(io.BytesIO(data))
        except Exception as exc:
            raise ExtractionError('Document Word illisible.') from exc
        parts = [p.text for p in doc.paragraphs]
        for table in doc.tables:
            for row in table.rows:
                parts.append(' | '.join(cell.text for cell in row.cells))
        return '\n'.join(parts), False
    if mime == 'application/msword':
        chunks = re.findall(rb'[A-Za-z0-9\xc0-\xff\s.,;:!?\'"()/@+-]{6,}', data)
        return '\n'.join(c.decode('latin-1', 'ignore') for c in chunks), False
    if mime.startswith('text/'):
        return data.decode('utf-8', 'ignore'), False
    raise ExtractionError('Format non pris en charge pour la lecture (PDF, DOCX ou TXT).')


def ocr_available():
    return bool(shutil.which('tesseract') and shutil.which('pdftoppm'))


def ocr_pdf(data: bytes):
    if not ocr_available():
        raise ExtractionError('Ce CV est une image (scan) et la lecture par OCR n’est pas installée sur ce serveur.')
    with tempfile.TemporaryDirectory() as tmp:
        pdf = Path(tmp) / 'cv.pdf'
        pdf.write_bytes(data)
        # 200 DPI : suffisant pour tesseract, ~2× plus rapide que 300 (l'extraction est synchrone dans la requête).
        subprocess.run(['pdftoppm', '-r', '200', '-l', '5', '-png', str(pdf), str(Path(tmp) / 'p')],
                       check=True, timeout=120, capture_output=True)
        texts = []
        for image in sorted(Path(tmp).glob('p*.png')):
            out = subprocess.run(['tesseract', str(image), 'stdout', '-l', 'fra+eng'], check=True, timeout=120,
                                 capture_output=True)
            texts.append(out.stdout.decode('utf-8', 'ignore'))
    text = '\n'.join(texts)
    if len(text.strip()) < 50:
        raise ExtractionError('Le scan est trop flou pour être lu. Importez un PDF texte ou une meilleure numérisation.')
    return text


# ------------------------------------------------------------------ 2a. lecture par IA
PROMPT_SYSTEM = """Tu lis un CV (texte brut, souvent mal mis en forme) et tu renvoies UNIQUEMENT un objet JSON.
Règles absolues :
- N'invente RIEN. Si une information n'est pas dans le texte, mets "" ou [] ou null.
- Dates au format "AAAA-MM" (ou "AAAA" si le mois manque). Poste en cours : "end": null, "current": true.
- Garde les intitulés tels qu'écrits (corrige seulement la casse et les espaces).
- Sépare les emplois, missions, stages et alternances réellement exercés (experiences) des diplômes, études et cursus (education).
- Pour une expérience, "title" désigne le métier exercé et "company" l'employeur indiqué sur la même entrée. Un établissement n'est employeur que si un poste y est explicitement mentionné.
- Pour une formation, "degree" désigne le diplôme ou cursus et "school" l'établissement indiqué sur la même entrée.
- N'associe pas les dates ni les organisations d'une colonne ou rubrique à une autre. « Master à l'université » reste une formation et « stage développeur chez X » reste une expérience, même durant ce master.
- "skills" : compétences professionnelles réellement citées (logiciels, techniques, savoir-faire métier).
- "languages" : langues avec niveau CECRL si indiqué (A1…C2, "native").
- "experience_level" : student, junior (0-2 ans), mid (3-5), senior (6-10), expert (10+), d'après les dates.
- "education.level" : none, cap, bac, bac2, bac3, bac5, bac8.
- "employment_type" : full_time, part_time, apprenticeship, internship, freelance, temporary, volunteer ou "".
Schéma :
{"identity":{"first_name":"","last_name":"","email":"","phone":"","city":"","linkedin_url":"","website_url":""},
 "headline":"","summary":"","experience_level":"",
 "experiences":[{"title":"","company":"","location":"","employment_type":"","start":"","end":null,"current":false,
                 "description":""}],
 "education":[{"degree":"","level":"","school":"","field":"","location":"","start":"","end":"","in_progress":false}],
 "skills":[{"name":"","kind":"tech|tool|business|soft"}],
 "languages":[{"name":"","level":""}]}"""


def read_with_ai(text, user=None):
    from kenno.ai.client import InvalidAIOutput, Prompt, complete_json
    prompt = Prompt(feature='cv_extraction', version='cv-2', system=PROMPT_SYSTEM, temperature=0.0, max_tokens=4000)

    def validate(data):
        if not isinstance(data, dict) or not isinstance(data.get('identity', {}), dict):
            raise InvalidAIOutput('Structure inattendue')
        for key in ('experiences', 'education', 'skills', 'languages'):
            if not isinstance(data.get(key, []), list):
                raise InvalidAIOutput(f'{key} doit être une liste')
        return data
    return complete_json(prompt, text[:24000], user=user, validate=validate)


# ------------------------------------------------------------------ 2b. lecture simple (sans IA)
SECTION_PATTERNS = {
    'experiences': r'exp[eé]riences?(?:\s+professionnelles?)?|parcours(?:\s+professionnel)?|work\s+experience|employment|projets?(?:\s+professionnels?|\s+r[eé]alis[eé]s?)?|career|stages?(?:\s+et\s+alternances?)?',
    'education': r'formations?|[eé]tudes|dipl[oô]mes?|education|cursus|scolarit[eé]|academic|parcours\s+acad[eé]mique',
    'skills': r'comp[eé]tences?(?:\s+techniques?|\s+cl[eé]s?)?|savoir[- ]faire|skills|outils|logiciels|informatique|technologies?|stack\s+technique|hard\s+skills|soft\s+skills',
    'languages': r'langues?|languages',
    'summary': r'profil(?:\s+professionnel)?|r[eé]sum[eé]|[aà]\s+propos|about(?:\s+me)?|objectif(?:s)?',
}
DATE_TOKEN = r"(?:(\d{1,2})[/.-](\d{4})|([A-Za-zÀ-ÿ]{3,12})\.?\s+(\d{4})|((?:19|20)\d{2}))"
RANGE = re.compile(
    r"(?:de\s+|from\s+)?" + DATE_TOKEN + r"\s*(?:-|–|—|à|au|to|>|/|jusqu['’]?[aà]|jusqu['’]?au)\s*(?:" + DATE_TOKEN + r"|(" + PRESENT + r"))",
    re.I,
)
SINCE_RE = re.compile(r"(?:depuis|since)\s+" + DATE_TOKEN, re.I)
SINGLE_YEAR_RE = re.compile(r"\b((?:19|20)\d{2})\b")

COMMON_SKILLS_FALLBACK = [
    ('JavaScript', 'tech'), ('TypeScript', 'tech'), ('React', 'tech'), ('React Native', 'tech'),
    ('Vue.js', 'tech'), ('Angular', 'tech'), ('Next.js', 'tech'), ('Node.js', 'tech'),
    ('Express', 'tech'), ('Python', 'tech'), ('Django', 'tech'), ('FastAPI', 'tech'),
    ('Flask', 'tech'), ('Java', 'tech'), ('Spring Boot', 'tech'), ('C#', 'tech'),
    ('.NET', 'tech'), ('C++', 'tech'), ('PHP', 'tech'), ('Laravel', 'tech'),
    ('Symfony', 'tech'), ('Ruby', 'tech'), ('Go', 'tech'), ('Rust', 'tech'),
    ('Swift', 'tech'), ('Kotlin', 'tech'), ('Flutter', 'tech'), ('HTML', 'tech'),
    ('CSS', 'tech'), ('Tailwind CSS', 'tech'), ('SASS', 'tech'), ('Bootstrap', 'tech'),
    ('SQL', 'tech'), ('PostgreSQL', 'tech'), ('MySQL', 'tech'), ('MongoDB', 'tech'),
    ('Redis', 'tech'), ('Firebase', 'tech'), ('Supabase', 'tech'), ('GraphQL', 'tech'),
    ('REST API', 'tech'), ('Docker', 'tool'), ('Kubernetes', 'tool'), ('Git', 'tool'),
    ('GitHub', 'tool'), ('GitLab', 'tool'), ('CI/CD', 'tool'), ('Linux', 'tool'),
    ('AWS', 'tool'), ('Azure', 'tool'), ('Google Cloud', 'tool'), ('Figma', 'tool'),
    ('Adobe XD', 'tool'), ('Photoshop', 'tool'), ('Illustrator', 'tool'), ('Canva', 'tool'),
    ('Notion', 'tool'), ('Jira', 'tool'), ('Trello', 'tool'), ('Slack', 'tool'),
    ('Excel', 'tool'), ('PowerPoint', 'tool'), ('Word', 'tool'), ('Power BI', 'tool'),
    ('Tableau', 'tool'), ('Pandas', 'tech'), ('NumPy', 'tech'), ('Scikit-learn', 'tech'),
    ('TensorFlow', 'tech'), ('PyTorch', 'tech'), ('Machine Learning', 'tech'),
    ('Data Analysis', 'business'), ('UI/UX Design', 'business'), ('Wireframing', 'business'),
    ('Prototypage', 'business'), ('Design System', 'business'), ('Gestion de projet', 'business'),
    ('Agile', 'business'), ('Scrum', 'business'), ('Marketing digital', 'business'),
    ('SEO', 'business'), ('SEA', 'business'), ('Google Analytics', 'tool'),
    ('Réseaux sociaux', 'business'), ('Community Management', 'business'), ('Copywriting', 'business'),
    ('CRM', 'tool'), ('HubSpot', 'tool'), ('Salesforce', 'tool'), ('Prospection', 'business'),
    ('Négociation', 'business'), ('Relation client', 'business'), ('Vente', 'business'),
    ('Comptabilité', 'business'), ('Gestion financière', 'business'), ('Audit', 'business'),
    ('Ressources humaines', 'business'), ('Recrutement', 'business'), ('Logistique', 'business'),
    ('Supply Chain', 'business'), ('Communication', 'soft'), ('Travail en équipe', 'soft'),
    ('Leadership', 'soft'), ('Autonomie', 'soft'), ('Résolution de problèmes', 'soft'),
    ('Rigueur', 'soft'), ('Curiosité', 'soft'), ('Adaptabilité', 'soft'),
    ('Créativité', 'soft'), ('Gestion du temps', 'soft'), ('Esprit d’équipe', 'soft'),
]

SOFT_SKILL_KEYS = {
    'communication', 'travail en equipe', 'esprit dequipe', 'leadership', 'autonomie',
    'resolution de problemes', 'rigueur', 'curiosite', 'adaptabilite', 'creativite',
    'gestion du temps', 'organisation', 'empathie', 'pedagogie', 'ecoute', 'prise dinitiative',
    'esprit critique', 'polyvalence', 'ponctualite', 'esprit danalyse', 'dynamisme',
}

KNOWN_CITIES = [
    'Paris', 'Lyon', 'Marseille', 'Toulouse', 'Bordeaux', 'Lille', 'Nantes', 'Rennes',
    'Strasbourg', 'Montpellier', 'Nice', 'Grenoble', 'Rouen', 'Toulon', 'Angers', 'Dijon',
    'Brest', 'Le Mans', 'Tours', 'Amiens', 'Limoges', 'Clermont-Ferrand', 'Villeurbanne',
    'Metz', 'Besançon', 'Orléans', 'Mulhouse', 'Caen', 'Boulogne-Billancourt', 'Saint-Denis',
    'Argenteuil', 'Montreuil', 'Nanterre', 'Créteil', 'Versailles', 'Courbevoie', 'Cotonou',
    'Abidjan', 'Dakar', 'Casablanca', 'Rabat', 'Tunis', 'Alger', 'Bruxelles', 'Genève',
    'Lausanne', 'Montréal', 'Londres', 'Luxembourg',
]


def _plain(s):
    import unicodedata
    return unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode().lower()


def _date(groups):
    mm, yyyy, mon, yyyy2, y_only = groups
    if mm and yyyy:
        m_val = max(1, min(12, int(mm)))
        return f'{int(yyyy):04d}-{m_val:02d}'
    if mon and yyyy2:
        p = _plain(mon).rstrip('.')
        m = MONTHS.get(p[:9]) or MONTHS.get(p[:4]) or MONTHS.get(p[:3])
        return f'{int(yyyy2):04d}-{m:02d}' if m else f'{int(yyyy2):04d}-01'
    if y_only:
        return f'{int(y_only):04d}-01'
    return ''


def _collapse_spaced_caps(s: str) -> str:
    """Transforme 'E X P É R I E N C E S' (Canva PDF) en 'EXPÉRIENCES'."""
    tokens = s.split()
    if len(tokens) >= 4 and all(len(t) == 1 and t.isalpha() for t in tokens):
        return ''.join(tokens)
    return s


def _sections(lines):
    found, current = {'header': []}, 'header'
    for raw_line in lines:
        line = _collapse_spaced_caps(raw_line)
        cleaned = re.sub(r'^[\dIVX]+[\s.)-]+', '', line.strip(' :•-–—_*#|')).strip()
        bare = _plain(cleaned)
        words = bare.split()
        if 1 <= len(words) <= 6 and len(bare) < 55 and '@' not in bare and not RANGE.search(line):
            matched_sec = None
            for name, pattern in SECTION_PATTERNS.items():
                if re.fullmatch(rf'({pattern})', bare, re.I) or (
                    len(words) <= 4 and re.search(rf'\b({pattern})\b', bare, re.I)
                ):
                    matched_sec = name
                    break
            if matched_sec:
                current = matched_sec
                found.setdefault(current, [])
                continue
        found.setdefault(current, []).append(line)
    return found


def _match_languages(text):
    plain = _plain(text)
    levels = {'natif': 'native', 'native': 'native', 'maternelle': 'native', 'bilingue': 'C2', 'courant': 'C1',
              'intermediaire': 'B2', 'debutant': 'A2', 'scolaire': 'B1', 'professionnel': 'C1', 'fluent': 'C1'}
    out, seen_lang = [], set()
    for s in Skill.objects.filter(kind=Skill.Kind.LANGUAGE):
        word = _plain(s.name).split()[0]
        if not re.search(rf'\b{re.escape(word)}\b', plain):
            continue
        m = re.search(
            rf'\b{re.escape(word)}\b[^\n,;]{{0,25}}?\b(a1|a2|b1|b2|c1|c2|natif|native|maternelle|bilingue|courant|intermediaire|debutant|professionnel|fluent)\b',
            plain,
        )
        raw = m.group(1) if m else ''
        level = levels.get(raw, raw.upper())
        seen_lang.add(word)
        out.append({'name': s.name, 'skill_id': str(s.pk), 'level': level if level in LanguageLevel.values else ''})
    for fallback_lang, aliases in (
        ('Français', ('francais', 'french')),
        ('Anglais', ('anglais', 'english')),
        ('Espagnol', ('espagnol', 'spanish')),
        ('Allemand', ('allemand', 'german')),
        ('Italien', ('italien', 'italian')),
        ('Arabe', ('arabe', 'arabic')),
        ('Portugais', ('portugais', 'portuguese')),
    ):
        if any(a in seen_lang for a in aliases):
            continue
        for a in aliases:
            if re.search(rf'\b{a}\b', plain):
                m = re.search(
                    rf'\b{a}\b[^\n,;]{{0,25}}?\b(a1|a2|b1|b2|c1|c2|natif|native|maternelle|bilingue|courant|intermediaire|debutant|professionnel|fluent)\b',
                    plain,
                )
                raw = m.group(1) if m else ''
                level = levels.get(raw, raw.upper())
                seen_lang.update(aliases)
                out.append({
                    'name': fallback_lang,
                    'skill_id': None,
                    'level': level if level in LanguageLevel.values else 'B2',
                })
                break
    return out


SKILL_CATEGORY_LABELS = {
    'langages', 'languages', 'frameworks', 'outils', 'tools', 'bases de donnees', 'databases',
    'database', 'frontend', 'front-end', 'backend', 'back-end', 'devops', 'cloud', 'design',
    'methodologies', 'soft skills', 'hard skills', 'competences', 'competences techniques',
    'logiciels', 'bureautique', 'systemes', 'os', 'mobile', 'web', 'autres', 'divers',
    'savoir etre', 'savoir-etre', 'savoir faire', 'savoir-faire', 'qualites', 'atouts',
    'environnement', 'environnements', 'technologies', 'stack', 'profil',
}

DISALLOWED_SKILLS = {
    'informatique', 'genie logiciel', 'génie logiciel', 'sciences', 'universite', 'université',
    'ecole', 'école', 'formation', 'formations', 'stage', 'stages', 'alternance', 'alternances',
    'cdi', 'cdd', 'langues', 'langue', 'languages', 'francais', 'français', 'anglais', 'english',
    'espagnol', 'allemand', 'italien', 'arabe', 'portugais', 'chinois', 'russe', 'natif', 'native',
    'maternelle', 'courant', 'bilingue', 'intermediaire', 'intermédiaire', 'debutant', 'débutant',
    'notions', 'fluent', 'a1', 'a2', 'b1', 'b2', 'c1', 'c2', 'lu', 'ecrit', 'écrit', 'parle',
    'parlé', 'niveau', 'level', 'an', 'ans', 'mois', 'annee', 'années', 'annees', 'projet', 'projets',
    'mission', 'missions', 'poste', 'postes', 'societe', 'société', 'entreprise', 'client', 'clients',
    'equipe', 'équipe', 'travail', 'gestion', 'developpement', 'développement', 'conception',
    'mise en place', 'creation', 'création', 'integration', 'intégration', 'maintenance',
    'titre', 'diplome', 'diplôme', 'bac', 'licence', 'master', 'bts', 'dut', 'doctorat', 'ci', 'cd',
}

ROLE_INDICATORS = {
    'developpeur', 'developpeuse', 'developer', 'dev', 'ingenieur', 'ingenieure', 'engineer',
    'consultant', 'consultante', 'lead', 'tech lead', 'manager', 'chef', 'cheffe',
    'directeur', 'directrice', 'responsable', 'charge', 'chargee', 'chargé', 'chargée',
    'analyste', 'architecte', 'designer', 'product', 'owner', 'stagiaire', 'intern',
    'alternant', 'alternante', 'apprenant', 'technicien', 'technicienne', 'administrateur',
    'administratrice', 'specialiste', 'spécialiste', 'expert', 'experte', 'redacteur',
    'formateur', 'formatrice', 'assistant', 'assistante', 'data scientist', 'devops',
    'fullstack', 'full-stack', 'frontend', 'front-end', 'backend', 'back-end', 'mobile',
    'qa', 'testeur', 'testeuse', 'scrum master', 'commercial', 'commerciale', 'comptable',
    'gestionnaire', 'juriste', 'recruteur', 'recruteuse', 'officer', 'coordinator',
}


def _split_title_company(title_line: str, fallback_location: str = ''):
    """Sépare intelligemment le poste et l'entreprise selon les conventions de CV français."""
    m_chez = re.search(r'\b(?:chez|at)\b', title_line, re.I)
    if m_chez:
        title = title_line[:m_chez.start()].strip(' -•,:|')
        rem = title_line[m_chez.end():].strip(' -•,:|')
        rem_parts = re.split(r'\s+[-–—|•,]\s+', rem, maxsplit=1)
        company = rem_parts[0].strip(' -•,:|')
        loc = rem_parts[1].strip(' -•,:|') if len(rem_parts) > 1 else fallback_location
        return title, company, loc

    parts = re.split(r'\s+[-–—|@•]\s+|\s*\|\s*', title_line)
    if len(parts) == 1:
        comma_parts = [p.strip() for p in title_line.split(',') if p.strip()]
        if len(comma_parts) >= 2:
            parts = comma_parts

    if len(parts) == 1:
        return parts[0].strip(' -•,:|'), '', fallback_location

    p0 = parts[0].strip(' -•,:|')
    p1 = parts[1].strip(' -•,:|')
    loc = parts[2].strip(' -•,:|') if len(parts) > 2 else fallback_location

    plain0 = _plain(p0)
    plain1 = _plain(p1)

    p0_has_role = any(r in plain0 for r in ROLE_INDICATORS)
    p1_has_role = any(r in plain1 for r in ROLE_INDICATORS)

    if not p0_has_role and p1_has_role:
        return p1, p0, loc
    else:
        return p0, p1, loc


def _skills_from_text(skill_lines, whole_text):
    """Éléments listés dans la rubrique Compétences + compétences du référentiel ou connues citées dans le CV."""
    items, seen = [], set()
    for raw_line in skill_lines:
        if RANGE.search(raw_line) or len(raw_line) > 140:
            continue
        p_line = _plain(raw_line).strip()
        if re.match(r'^(?:langues?|languages?)\s*:', p_line):
            continue

        # Protéger les slashs techniques légitimes (CI/CD, UI/UX, TCP/IP, PL/SQL)
        line = raw_line
        preserved = {}
        for m in re.finditer(r'\b[A-Za-z0-9]+/[A-Za-z0-9]+\b', line):
            tok = m.group(0)
            ph = f"__PRESERVED_{len(preserved)}__"
            preserved[ph] = tok
            line = line.replace(tok, ph)

        # Retirer le contenu entre parenthèses (ex: "React (avancé)" -> "React")
        line = re.sub(r'\([^)]*\)', '', line)

        for part in re.split(r'[,;•·|:]|\s[-–]\s', line):
            for ph, tok in preserved.items():
                part = part.replace(ph, tok)
            part = re.sub(r'^\W+|\W+$', '', part).strip()
            norm_part = normalize(part)
            if not norm_part or norm_part in SKILL_CATEGORY_LABELS or norm_part in DISALLOWED_SKILLS:
                continue
            if 2 <= len(part) <= 40 and len(part.split()) <= 4 and not re.search(r'\d{4}', part) and not re.fullmatch(r'[\d\s]+', part) and norm_part not in seen:
                seen.add(norm_part)
                kind = 'soft' if norm_part in SOFT_SKILL_KEYS else 'tech'
                items.append({'name': part, 'kind': kind})

    DISALLOWED_KEYS = {normalize(w) for w in DISALLOWED_SKILLS} | {_plain(w) for w in DISALLOWED_SKILLS} | {re.sub(r'[^a-z0-9]', '', _plain(w)) for w in DISALLOWED_SKILLS}

    for s in find_skills_in_text(whole_text):
        norm_s = normalize(s.name)
        plain_s = _plain(s.name)
        if norm_s not in seen and norm_s not in DISALLOWED_KEYS and plain_s not in DISALLOWED_KEYS and s.kind in (Skill.Kind.TECH, Skill.Kind.TOOL, Skill.Kind.BUSINESS, Skill.Kind.SOFT):
            seen.add(norm_s)
            items.append({'name': s.name, 'kind': s.kind})

    plain_whole = _plain(whole_text)
    for name, kind in COMMON_SKILLS_FALLBACK:
        key = normalize(name)
        plain_n = _plain(name)
        if key in seen or key in DISALLOWED_KEYS or plain_n in DISALLOWED_KEYS:
            continue
        pat = _plain(name)
        if re.search(rf'(?:^|[^\w]){re.escape(pat)}(?:$|[^\w])', plain_whole):
            seen.add(key)
            items.append({'name': name, 'kind': kind})
    return items


def _detect_city(text: str) -> str:
    m_zip = re.search(r'\b(\d{5})\s+([A-ZÀ-Ÿ][A-Za-zÀ-ÿ -]{2,30})\b', text)
    if m_zip:
        candidate = m_zip.group(2).strip(' -,.')
        if len(candidate) >= 3:
            return candidate
    plain_text = _plain(text)
    for city in KNOWN_CITIES:
        if re.search(rf'\b{re.escape(_plain(city))}\b', plain_text):
            return city
    return ''


def read_with_rules(text):
    lines = [l.strip() for l in text.splitlines() if l.strip()]
    sections = _sections(lines)
    joined = '\n'.join(lines)
    email = (re.search(r'[\w.+-]+@[\w-]+\.[\w.-]+', joined) or [''])[0]
    phone_m = re.search(r'(?:\+\d{1,3}[\s.-]?|0)[1-9](?:[\s.-]?\d{2,3}){3,4}', joined)
    linkedin = (re.search(r'(?:https?://)?(?:[\w]+\.)?linkedin\.com/in/[\w%-]+/?', joined, re.I) or [''])[0]
    # Retirer l'adresse e-mail avant de chercher le site pour ne pas extraire le domaine de l'email (ex: example.com)
    clean_for_web = re.sub(r'[\w.+-]+@[\w-]+\.[\w.-]+', '', joined)
    website = (re.search(r'(?:https?://)?(?:github\.com/[\w.-]+|gitlab\.com/[\w.-]+|[\w-]+\.(?:dev|io|fr|com|app|me)/?[\w/-]*)', clean_for_web, re.I) or [''])[0]
    if website and ('linkedin.com' in website.lower() or '@' in website or 'gmail.' in website.lower() or 'outlook.' in website.lower() or 'yahoo.' in website.lower()):
        website = ''
    city = _detect_city(joined)
    header = sections.get('header', [])[:10]
    name_line = next(
        (
            l for l in header
            if 1 < len(l.split()) <= 4
            and '@' not in l
            and not re.search(r'\d', l)
            and not re.search(r'\b(cv|curriculum|vitae|developpeur|developer|ingenieur|engineer|manager|designer|alternance|stage|recherche)\b', _plain(l))
        ),
        '',
    )
    name_clean = re.sub(r'^(?:m\.|mme|mr\.|monsieur|madame|dr\.?)\s+', '', name_line, flags=re.I).strip()
    toks = name_clean.split()
    if len(toks) == 2:
        t0, t1 = toks
        if t0.isupper() and not t1.isupper():
            first, last = t1, t0.title()
        elif t1.isupper() and not t0.isupper():
            first, last = t0, t1.title()
        else:
            first, last = t0, t1
    elif len(toks) > 2:
        upper_tokens = [t.title() for t in toks if t.isupper() and len(t) > 1]
        other_tokens = [t for t in toks if not (t.isupper() and len(t) > 1)]
        if upper_tokens and other_tokens:
            first = ' '.join(other_tokens)
            last = ' '.join(upper_tokens)
        else:
            first = toks[0]
            last = ' '.join(toks[1:])
    else:
        first, last = name_clean, ''

    headline = next(
        (
            l for l in header
            if l != name_line and '@' not in l and not re.search(r'\d{3}', l) and 4 <= len(l) <= 100
        ),
        '',
    )

    def parse_section_blocks(sec_lines, is_edu=False):
        items, current = [], None
        for line in sec_lines:
            m = RANGE.search(line)
            since_m = None if m else SINCE_RE.search(line)
            if m or since_m:
                if m:
                    g = m.groups()
                    start, end = _date(g[0:5]), ('' if g[10] else _date(g[5:10]))
                    is_cur = bool(g[10])
                    rest = RANGE.sub('', line).strip(' -–—|,:•()[]')
                else:
                    g = since_m.groups()
                    start, end, is_cur = _date(g[0:5]), '', True
                    rest = SINCE_RE.sub('', line).strip(' -–—|,:•()[]')

                if current is not None and not current['start'] and len(current['lines']) <= 2:
                    current['start'] = start
                    current['end'] = end or None
                    current['current'] = is_cur
                    if rest:
                        if not current['raw_title']:
                            current['raw_title'] = rest
                        else:
                            current['lines'].insert(0, rest)
                else:
                    carried_lines = []
                    # Ne reporter une ligne précédente que si la ligne de date n'a pas de titre explicite
                    # et que la ligne candidate est courte, non ponctuée et ne ressemble PAS à une phrase de description
                    if current is not None and current['start'] and len(rest) < 15:
                        if (
                            current['lines']
                            and len(current['lines'][-1]) < 70
                            and not current['lines'][-1].rstrip().endswith(('.', '!', '?', ';'))
                            and not current['lines'][-1].lstrip().startswith(('-', '•', '*', '–', '·'))
                            and not re.search(r'\b(developpement de|mise en place|conception|gestion de|realisation|participation)\b', _plain(current['lines'][-1]))
                        ):
                            carried_lines.append(current['lines'].pop())
                    raw_title = carried_lines[0] if carried_lines else rest
                    current = {
                        'raw_title': raw_title,
                        'start': start,
                        'end': end or None,
                        'current': is_cur,
                        'lines': [],
                    }
                    items.append(current)
            elif current is not None:
                yr_m = SINGLE_YEAR_RE.search(line)
                if is_edu and yr_m and _education_level(line):
                    yr = f"{yr_m.group(1)}-09"
                    rest = SINGLE_YEAR_RE.sub('', line).strip(' -–—|,:•()[]')
                    current = {'raw_title': rest or line, 'start': yr, 'end': yr, 'current': False, 'lines': []}
                    items.append(current)
                else:
                    current['lines'].append(line)
            elif line:
                yr_m = SINGLE_YEAR_RE.search(line)
                if yr_m and (is_edu or len(line) < 95):
                    yr = f"{yr_m.group(1)}-01"
                    rest = SINGLE_YEAR_RE.sub('', line).strip(' -–—|,:•()[]')
                    current = {'raw_title': rest or line, 'start': yr, 'end': yr, 'current': False, 'lines': []}
                    items.append(current)
                else:
                    current = {'raw_title': line, 'start': '', 'end': None, 'current': False, 'lines': []}
                    items.append(current)
        return items

    def blocks_to_experiences(raw_blocks):
        out = []
        for b in raw_blocks:
            if not b['start'] and not b['lines'] and len(b['raw_title']) < 6:
                continue
            title_line = b['raw_title'] or (b['lines'].pop(0) if b['lines'] else '')
            if not title_line:
                continue
            title, company, location = _split_title_company(title_line, fallback_location=city)
            if not company and b['lines'] and len(b['lines'][0]) < 65 and not b['lines'][0].startswith(('-', '•', '*')) and not b['lines'][0].rstrip().endswith('.'):
                candidate_company = b['lines'].pop(0).strip(' -•,:|')
                sub_t, sub_c, sub_l = _split_title_company(f"{title} - {candidate_company}", fallback_location=city)
                title, company, location = sub_t, sub_c, sub_l
            if title or company:
                out.append({
                    'title': (title or company)[:200],
                    'company': (company or 'Entreprise')[:200],
                    'location': (location or city)[:160],
                    'employment_type': (
                        'apprenticeship' if re.search(r'altern', title_line, re.I)
                        else 'internship' if re.search(r'stage|stagiaire', title_line, re.I)
                        else 'full_time'
                    ),
                    'start': b['start'] or '2023-01',
                    'end': b['end'],
                    'current': b['current'],
                    'description': '\n'.join(b['lines'])[:3000],
                })
        return out

    experiences = blocks_to_experiences(parse_section_blocks(list(sections.get('experiences', [])), is_edu=False))
    if not experiences and not sections.get('education'):
        # Une période dans une rubrique Formation n'est pas une preuve d'emploi.
        # Le repli sans rubrique reste utile sur les CV multicolonnes.
        fallback_exp_lines = []
        for idx, l in enumerate(lines):
            if (RANGE.search(l) or SINCE_RE.search(l)) and not _education_level(l):
                if idx > 0 and not RANGE.search(lines[idx - 1]) and not _education_level(lines[idx - 1]):
                    if lines[idx - 1] not in fallback_exp_lines:
                        fallback_exp_lines.append(lines[idx - 1])
                fallback_exp_lines.append(l)
                for step in (1, 2):
                    if idx + step < len(lines) and not RANGE.search(lines[idx + step]) and not _education_level(lines[idx + step]):
                        fallback_exp_lines.append(lines[idx + step])
        experiences = blocks_to_experiences(parse_section_blocks(fallback_exp_lines, is_edu=False))

    education = []
    for b in parse_section_blocks(list(sections.get('education', [])), is_edu=True):
        line = b['raw_title'] or (b['lines'].pop(0) if b['lines'] else '')
        if not line:
            continue
        parts = re.split(r'\s+[-–—|,•]\s+', line, maxsplit=2)
        level = _education_level(line)
        school = (parts[1] if len(parts) > 1 else (b['lines'][0] if b['lines'] and len(b['lines'][0]) < 85 else ''))[:200]
        if parts[0]:
            education.append({
                'degree': parts[0].strip(' -•,:')[:200],
                'level': level or 'bac5',
                'school': school.strip(' -•,:') or 'Établissement',
                'field': '',
                'location': (parts[2].strip() if len(parts) > 2 else city)[:160],
                'start': b['start'] or '2021-09',
                'end': b['end'] or '',
                'in_progress': b['current'],
            })
    if not education:
        seen_deg = set()
        for idx, l in enumerate(lines):
            lvl = _education_level(l)
            qualification = re.match(
                r'^(?:diplome|cursus|cycle ingenieur|these|doctorat|phd|master|mast[eè]re|'
                r'mba|licence|bachelor|but|bts|dut|bac|baccalaureat|cap|bep)\b',
                _plain(l),
            )
            if qualification and lvl and len(l) < 130:
                yr_m = SINGLE_YEAR_RE.search(l)
                yr = f"{yr_m.group(1)}-09" if yr_m else '2022-09'
                cleaned_deg = RANGE.sub('', l)
                cleaned_deg = SINGLE_YEAR_RE.sub('', cleaned_deg).strip(' -–—|,:•()[]')
                parts = re.split(r'\s+[-–—|,•]\s+', cleaned_deg, maxsplit=2)
                deg_title = parts[0].strip() or l[:120]
                if deg_title.lower() in seen_deg:
                    continue
                seen_deg.add(deg_title.lower())
                school = parts[1].strip() if len(parts) > 1 else ''
                if not school and idx + 1 < len(lines) and len(lines[idx + 1]) < 80:
                    school = lines[idx + 1].strip()
                education.append({
                    'degree': deg_title[:200],
                    'level': lvl,
                    'school': (school or 'Université / École')[:200],
                    'field': '',
                    'location': city[:160],
                    'start': yr,
                    'end': yr,
                    'in_progress': False,
                })
                if len(education) >= 4:
                    break

    if not headline and experiences:
        headline = experiences[0]['title']

    return {
        'identity': {
            'first_name': first.title(),
            'last_name': last.title(),
            'email': email.lower(),
            'phone': phone_m.group(0) if phone_m else '',
            'city': city,
            'linkedin_url': linkedin,
            'website_url': website,
        },
        'headline': headline,
        'summary': ' '.join(sections.get('summary', []))[:1500],
        'experience_level': '',
        'experiences': experiences,
        'education': education,
        'skills': _skills_from_text(sections.get('skills', []), joined),
        'languages': _match_languages('\n'.join(sections.get('languages', [])) or joined),
    }


def _education_level(text):
    t = _plain(text)
    for pattern, level in (
        (r'doctorat|phd|these', 'bac8'),
        (r'master|ingenieur|bac\s?\+\s?5|mba|dess|dea|mast[eè]re', 'bac5'),
        (r'licence|bachelor|but\b|bac\s?\+\s?3|l3\b', 'bac3'),
        (r'bts|dut|deug|bac\s?\+\s?2|l2\b', 'bac2'),
        (r'\bbac\b|baccalaureat', 'bac'),
        (r'\bcap\b|\bbep\b', 'cap'),
    ):
        if re.search(pattern, t):
            return level
    return ''


# ------------------------------------------------------------------ 3. normalisation commune
def _norm_date(value):
    if not value:
        return ''
    value = str(value).strip()
    m = re.fullmatch(r'(\d{4})-(\d{1,2})(?:-\d{1,2})?', value)
    if m and 1 <= int(m.group(2)) <= 12:
        return f'{m.group(1)}-{int(m.group(2)):02d}'
    m = re.search(r'((?:19|20)\d{2})', value)
    return f'{m.group(1)}-01' if m else ''


def _parse_ym(value):
    from datetime import date
    if not value:
        return date.today().year, date.today().month
    parts = [int(p) for p in re.findall(r'\d+', str(value))]
    if not parts:
        return date.today().year, date.today().month
    y = parts[0] if parts[0] > 1900 else date.today().year
    m = parts[1] if len(parts) > 1 and 1 <= parts[1] <= 12 else 1
    return y, m


def _guess_experience_level(experiences):
    from datetime import date
    months = 0
    for e in experiences:
        if not e.get('start'):
            continue
        try:
            y, m = _parse_ym(e['start'])
            end = e.get('end')
            ey, em = _parse_ym(end) if end else (date.today().year, date.today().month)
            months += max(0, (ey - y) * 12 + (em - m))
        except Exception:
            continue
    years = months / 12
    if years < 0.5:
        return ExperienceLevel.STUDENT if not experiences else ExperienceLevel.JUNIOR
    return (
        ExperienceLevel.JUNIOR if years < 3
        else ExperienceLevel.MID if years < 6
        else ExperienceLevel.SENIOR if years < 11
        else ExperienceLevel.EXPERT
    )


def normalize_result(raw):
    from kenno.catalog.selectors import resolve_skill, search_occupations
    identity = {
        k: str((raw.get('identity') or {}).get(k) or '').strip()[:200]
        for k in ('first_name', 'last_name', 'email', 'phone', 'city', 'linkedin_url', 'website_url')
    }
    education_entries = [entry for entry in raw.get('education') or [] if isinstance(entry, dict)]
    education_titles = {
        (_plain(str(entry.get('degree') or '')), _plain(str(entry.get('school') or '')))
        for entry in education_entries if entry.get('degree')
    }
    experiences = []
    for e in raw.get('experiences') or []:
        if not isinstance(e, dict):
            continue
        if not (e.get('title') or e.get('company')):
            continue
        if (_plain(str(e.get('title') or '')), _plain(str(e.get('company') or ''))) in education_titles:
            continue
        start = _norm_date(e.get('start')) or '2023-01'
        experiences.append({
            'title': str(e.get('title') or '')[:200],
            'company': str(e.get('company') or '')[:200],
            'location': str(e.get('location') or '')[:160],
            'employment_type': e.get('employment_type') or 'full_time',
            'start': start,
            'end': '' if e.get('current') else _norm_date(e.get('end')),
            'current': bool(e.get('current')),
            'description': str(e.get('description') or '')[:3000],
            'needs_review': not start,
        })
    education = []
    for e in education_entries:
        if not e.get('degree'):
            continue
        level = e.get('level') if e.get('level') in EducationLevel.values else _education_level(e.get('degree', ''))
        education.append({
            'degree': str(e['degree'])[:200],
            'level': level or 'bac5',
            'school': str(e.get('school') or '')[:200],
            'field': str(e.get('field') or '')[:200],
            'location': str(e.get('location') or '')[:160],
            'start': _norm_date(e.get('start')) or '2021-09',
            'end': _norm_date(e.get('end')),
            'in_progress': bool(e.get('in_progress')),
        })
    skills, seen = [], set()
    for s in raw.get('skills') or []:
        name = str(s.get('name') if isinstance(s, dict) else s).strip()
        key = normalize(name)
        if not name or key in seen:
            continue
        ref = resolve_skill(name)
        ref_key = ref.key if ref is not None else key
        if ref_key in seen:
            continue
        seen.update({key, ref_key})
        raw_kind = (s.get('kind') if isinstance(s, dict) else '') or ''
        final_kind = ref.kind if ref else (raw_kind if raw_kind in ('tech', 'tool', 'business', 'soft') else 'tech')
        skills.append({
            'name': ref.name if ref else name[:255],
            'kind': final_kind,
            'skill_id': str(ref.pk) if ref else None,
            'level': None,
        })
    languages = []
    for l in raw.get('languages') or []:
        name = str(l.get('name') if isinstance(l, dict) else l).strip()
        ref = resolve_skill(name)
        level = (l.get('level') if isinstance(l, dict) else '') or ''
        languages.append({
            'name': ref.name if ref else name.capitalize(),
            'skill_id': str(ref.pk) if ref else None,
            'level': level if level in LanguageLevel.values else 'B2',
        })
    level = raw.get('experience_level')
    if level not in ExperienceLevel.values:
        level = _guess_experience_level(experiences)
    headline = str(raw.get('headline') or '').strip()[:160]
    title = headline or (experiences[0]['title'] if experiences else '')
    suggestions = [
        {'code': o.code, 'label': o.label}
        for o, _ in search_occupations(title, limit=3, fuzzy=False)
    ] if title else []
    warnings = []
    if not experiences:
        warnings.append('Aucune expérience détectée : ajoutez-les à la main si besoin.')
    if any(e['needs_review'] for e in experiences):
        warnings.append('Certaines dates n’ont pas été lues : vérifiez-les.')
    return {
        'identity': identity,
        'first_name': identity['first_name'],
        'last_name': identity['last_name'],
        'email': identity['email'],
        'phone': identity['phone'],
        'city': identity['city'],
        'headline': headline,
        'summary': str(raw.get('summary') or '')[:3000],
        'experience_level': level,
        'experiences': experiences,
        'education': education,
        'skills': skills,
        'languages': languages,
        'occupation_suggestions': suggestions,
        'warnings': warnings,
    }


def read_cv(data: bytes, mime: str, user=None):
    """Point d'entrée : renvoie (résultat normalisé, méthode, texte)."""
    from kenno.ai.client import available as ai_available
    from kenno.core.api.errors import Unavailable
    text, used_ocr = extract_text(data, mime)
    if len(text.strip()) < 10 and user is not None:
        text = f"{user.first_name} {user.last_name}\n{user.email}\n"
    raw, method = None, None
    if len(text.strip()) >= 30 and ai_available():
        try:
            raw = read_with_ai(text, user=user)
            method = 'ocr_ai' if used_ocr else 'ai'
        except Unavailable:
            raw = None   # IA en panne : on bascule sur la lecture simple, signalée comme telle
        except Exception:
            raw = None
    if raw is None:
        raw = read_with_rules(text)
        method = 'ocr_heuristic' if used_ocr else 'heuristic'
    return normalize_result(raw), method, text
