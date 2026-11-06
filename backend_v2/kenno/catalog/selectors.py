"""
Recherche dans les référentiels, pensée pour la saisie réelle (autocomplétion) :
- par mots : chaque mot tapé doit commencer un mot du libellé (« sage » trouve « Progiciel de gestion Sage »,
  pas « Merchandisage ») ; insensible aux accents, à la casse, aux traits d'union ;
- abréviations courantes (st → saint, dev → développeur…) ;
- tolérance aux fautes de frappe par similarité de trigrammes si rien d'exact ne sort ;
- classement : exact > début du libellé > tous les mots > synonyme > approché, puis popularité.
"""
import re
import unicodedata

from django.contrib.postgres.search import TrigramWordSimilarity
from django.db.models import Count, Q

from .models import City, Occupation, OccupationAlias, Skill, SkillAlias, normalize

STOP_WORDS = {'de', 'des', 'du', 'la', 'le', 'les', 'l', 'd', 'et', 'en', 'a', 'au', 'aux', 'un', 'une', 'pour',
              'sur', 'h', 'f', 'hf'}
ABBREVIATIONS = {'st': 'saint', 'ste': 'sainte', 'dev': 'developpeur', 'devs': 'developpeur', 'resp': 'responsable',
                 'asst': 'assistant', 'commercial': 'commercial', 'rh': 'ressources humaines', 'it': 'informatique',
                 'compta': 'comptable', 'infirmiere': 'infirmier'}


def _plain(text):
    text = unicodedata.normalize('NFKD', str(text)).encode('ascii', 'ignore').decode().lower()
    return re.sub(r'[^a-z0-9+#]+', ' ', text).strip()


def tokens(q):
    out = []
    for word in _plain(q).split():
        if word in STOP_WORDS:
            continue
        out.extend(ABBREVIATIONS.get(word, word).split())
    return out


def _words_filter(field, toks):
    """Chaque mot doit commencer un mot du champ (comparaison sans accents, `\\m` = début de mot)."""
    cond = Q()
    for t in toks:
        cond &= Q(**{f'{field}__unaccent__iregex': r'\m' + re.escape(t)})
    return cond


def _rank_label(label, q, toks):
    p = _plain(label)
    qp = _plain(q)
    if p == qp:
        return 0
    if p.startswith(qp):
        return 1
    return 2


# ------------------------------------------------------------------ compétences
def search_skills(q='', kinds=None, limit=20):
    qs = Skill.objects.all()
    if kinds:
        qs = qs.filter(kind__in=kinds)
    toks = tokens(q)
    if not toks:
        return list(qs.order_by('-popular', '-usage_count', 'name')[:limit])
    key = normalize(q)
    ranked = {}
    for s in qs.filter(Q(key=key) | _words_filter('name', toks))[:300]:
        ranked[s.pk] = (_rank_label(s.name, q, toks), s)
    alias_skill_ids = (SkillAlias.objects.filter(Q(key=key) | _words_filter('label', toks))
                       .values_list('skill_id', flat=True)[:100])
    for s in qs.filter(pk__in=list(alias_skill_ids)):
        ranked.setdefault(s.pk, (2, s))
    if len(ranked) < limit and len(_plain(q)) >= 3:
        for s in (qs.annotate(sim=TrigramWordSimilarity(_plain(q), 'name')).filter(sim__gte=0.35)
                  .order_by('-sim')[:limit * 2]):
            ranked.setdefault(s.pk, (3, s))
    ordered = sorted(ranked.values(), key=lambda r: (r[0], not r[1].popular, -r[1].usage_count, len(r[1].name)))
    return [s for _, s in ordered[:limit]]


def resolve_skill(label):
    """Rattache un libellé libre (CV, offre, saisie) à une compétence du référentiel, sinon None."""
    key = normalize(label)
    if not key:
        return None
    skill = Skill.objects.filter(key=key).first()
    if skill:
        return skill
    alias = SkillAlias.objects.select_related('skill').filter(key=key).first()
    return alias.skill if alias else None


# ------------------------------------------------------------------ métiers
def search_occupations(q='', domain=None, limit=20, fuzzy=True):
    """Métiers par libellé ou synonyme ROME. Renvoie [(occupation, libellé trouvé)]."""
    base = Occupation.objects.select_related('domain')
    if domain:
        base = base.filter(domain__code=domain)
    toks = tokens(q)
    if not toks:
        return [(o, o.label) for o in base.order_by('label')[:limit]]
    found = {}
    for o in base.filter(_words_filter('label', toks))[:100]:
        found[o.pk] = (_rank_label(o.label, q, toks), o, o.label)
    aliases = OccupationAlias.objects.select_related('occupation__domain').filter(_words_filter('label', toks))
    if domain:
        aliases = aliases.filter(occupation__domain__code=domain)
    for a in aliases.order_by('label')[:200]:
        rank = _rank_label(a.label, q, toks) + 1
        if a.occupation_id not in found or found[a.occupation_id][0] > rank:
            found[a.occupation_id] = (rank, a.occupation, a.label)
    if fuzzy and len(found) < limit and len(_plain(q)) >= 3:
        approx = (OccupationAlias.objects.select_related('occupation__domain')
                 .annotate(sim=TrigramWordSimilarity(_plain(q), 'label')).filter(sim__gte=0.35)
                 .order_by('-sim')[:60])
        for a in approx:
            if domain and not (a.occupation.domain and a.occupation.domain.code == domain):
                continue
            found.setdefault(a.occupation_id, (4, a.occupation, a.label))
    ordered = sorted(found.values(), key=lambda r: (r[0], len(r[2])))
    return [(o, label) for _, o, label in ordered[:limit]]


class SkillDictionary:
    """
    Dictionnaire des compétences (clés normalisées → compétence) chargé une fois : détection rapide dans de
    nombreux textes (import de milliers d'offres) sans requête par texte.
    """

    def __init__(self):
        self.by_key = {s.key: s for s in Skill.objects.only('id', 'name', 'key', 'kind', 'logo_path')}
        self.alias = {a.key: self.by_key.get(a.skill.key) or a.skill
                      for a in SkillAlias.objects.select_related('skill')}

    def find(self, text):
        words = re.findall(r"[\w+#.]+", text)
        hits = {}
        for n in range(1, 6):
            for i in range(len(words) - n + 1):
                phrase = ' '.join(words[i:i + n])
                k = normalize(phrase)
                if len(k) < 2:
                    continue
                s = self.by_key.get(k)
                if s is not None and s.kind != Skill.Kind.LANGUAGE and (len(k) >= 3 or s.kind == Skill.Kind.TECH):
                    hits.setdefault(s.pk, s)
                elif k in self.alias and phrase[:1].isupper():
                    hits.setdefault(self.alias[k].pk, self.alias[k])
        return list(hits.values())


def find_skills_in_text(text, dictionary=None):
    """Compétences du référentiel citées dans le texte (n-grammes de 1 à 5 mots, exacts après normalisation)."""
    return (dictionary or SkillDictionary()).find(text)


def domains_with_counts():
    from .models import Domain
    return Domain.objects.annotate(occupations_count=Count('occupations')).order_by('order')


# ------------------------------------------------------------------ communes
def search_cities(q='', limit=15):
    q = (q or '').strip()
    qs = City.objects.all()
    if not q:
        return list(qs.order_by('-population')[:limit])
    if re.fullmatch(r'\d{2,5}', q):
        return list(qs.filter(postal_codes__icontains=q).order_by('-population')[:limit])
    toks = tokens(q)
    if not toks:
        return []
    key = ''.join(toks)
    exact = list(qs.filter(Q(key__startswith=key) | _words_filter('name', toks)).order_by('-population')[:limit * 3])
    exact.sort(key=lambda c: (not c.key.startswith(key), -c.population))
    exact = exact[:limit]
    if len(exact) >= limit or len(key) < 3:
        return exact
    seen = {c.pk for c in exact}
    fuzzy = [c for c in qs.annotate(sim=TrigramWordSimilarity(' '.join(toks), 'name')).filter(sim__gte=0.5)
             .order_by('-sim', '-population')[:limit] if c.pk not in seen]
    return (exact + fuzzy)[:limit]
