"""
Import du ROME 4.0 (France Travail, open data, sans clé) :
domaines → métiers → appellations (synonymes) → savoirs / savoir-être (compétences) → compétences typiques
par métier. Idempotent : relancer met à jour sans dupliquer.

    python manage.py import_rome                 # télécharge la dernière version
    python manage.py import_rome --file rome.zip # depuis une archive locale
"""
import io
import json
import zipfile

import requests
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

import re

from kenno.catalog.models import Domain, Occupation, OccupationAlias, OccupationSkill, Skill, SkillAlias, normalize

URL = 'https://api.francetravail.fr/api-nomenclatureemploi/v1/open-data/json'

# Catégories de savoirs ROME → type de compétence Kenno.
TOOL_SUBCATEGORIES = {'Logiciels, progiciels', 'Outils, machines, équipement matériel'}
SKIPPED_SUBCATEGORIES = {'Certifications', 'Habilitations'}   # gardés comme savoirs du métier, pas comme chips


def load(archive, part):
    name = next(n for n in archive.namelist() if part in n and n.endswith('.json'))
    raw = archive.read(name)
    for enc in ('utf-8', 'cp1252'):
        try:
            return json.loads(raw.decode(enc))
        except UnicodeDecodeError:
            continue
    raise CommandError(f'Encodage illisible : {name}')


class Command(BaseCommand):
    help = 'Importe le référentiel ROME (métiers, synonymes, compétences) depuis l’open data France Travail.'

    def add_arguments(self, parser):
        parser.add_argument('--file', help='Archive zip locale (sinon téléchargement).')

    def handle(self, *args, **opts):
        if opts.get('file'):
            data = open(opts['file'], 'rb').read()
        else:
            self.stdout.write('Téléchargement du ROME…')
            resp = requests.get(URL, timeout=180)
            resp.raise_for_status()
            data = resp.content
        archive = zipfile.ZipFile(io.BytesIO(data))
        version = archive.read(next(n for n in archive.namelist() if n.endswith('version.txt')))
        self.stdout.write(version.decode('cp1252', 'ignore').splitlines()[0])
        with transaction.atomic():
            self.import_tree(load(archive, 'arborescence_principale'))
            self.import_aliases(load(archive, 'referentiel_appellation'))
            skills = self.import_skills(load(archive, 'referentiel_savoir'), load(archive, 'referentiel_competence'))
            self.import_sheets(load(archive, 'fiche_emploi_metier'), skills)
            derive_tool_aliases()
        self.stdout.write(self.style.SUCCESS(
            f'ROME importé : {Domain.objects.count()} domaines, {Occupation.objects.count()} métiers, '
            f'{OccupationAlias.objects.count()} synonymes, {Skill.objects.exclude(source="kenno").count()} '
            f'compétences, {OccupationSkill.objects.count()} liens métier-compétence.'))

    def import_tree(self, tree):
        for order, dom in enumerate(tree['arbo_principale']):
            domain, _ = Domain.objects.update_or_create(
                code=f"rome-{dom['code_metier'].lower()}", defaults={'label': dom['libelle'], 'order': order})
            for sub in dom['liste_domaine_prof']:
                for m in sub['liste_metier']:
                    occ = Occupation.objects.filter(code=m['code_rome']).first() or Occupation(code=m['code_rome'])
                    occ.label, occ.domain, occ.subdomain, occ.source = m['libelle'], domain, sub['libelle'], 'rome'
                    occ.save()

    def import_aliases(self, appellations):
        occupations = {o.code: o for o in Occupation.objects.all()}
        existing = set(OccupationAlias.objects.values_list('occupation__code', 'key'))
        batch = []
        for a in appellations:
            occ = occupations.get(a.get('code_rome_parent'))
            if not occ:
                continue
            for label in {a['libelle'], a.get('libelle_court') or a['libelle']}:
                key = normalize(label)
                if (occ.code, key) in existing or key == occ.key:
                    continue
                existing.add((occ.code, key))
                batch.append(OccupationAlias(occupation=occ, label=label[:200], key=key))
        OccupationAlias.objects.bulk_create(batch, batch_size=2000)

    def import_skills(self, savoirs, competences):
        """Savoirs (connaissances, logiciels, outils) et savoir-être : les compétences proposées aux candidats."""
        by_key = {s.key: s for s in Skill.objects.all()}
        new, mapping = [], {}

        def upsert(label, kind, category):
            key = normalize(label)
            if not key:
                return None
            skill = by_key.get(key)
            if skill is None:
                skill = Skill(name=label[:255], key=key[:255], kind=kind, category=category[:80], source='rome')
                by_key[key] = skill
                new.append(skill)
            return skill

        for s in savoirs:
            if s.get('libelle_sous_categorie') in SKIPPED_SUBCATEGORIES:
                continue
            kind = Skill.Kind.TOOL if s.get('libelle_sous_categorie') in TOOL_SUBCATEGORIES else Skill.Kind.BUSINESS
            mapping[s['code_ogr']] = upsert(s['libelle'], kind, s.get('libelle_sous_categorie') or '')
        for c in competences['item_referentiel_competence']:
            if c.get('libelle_categorie') == 'Savoir-être professionnel':
                mapping[c['code_ogr']] = upsert(c['libelle'], Skill.Kind.SOFT, 'Savoir-être')
        Skill.objects.bulk_create(new, batch_size=2000)
        return {code: by_key[s.key] for code, s in mapping.items() if s is not None}

    def import_sheets(self, sheets, skills_by_code):
        occupations = {o.code: o for o in Occupation.objects.all()}
        OccupationSkill.objects.filter(occupation__source='rome').delete()
        batch, usage = [], {}
        for sheet in sheets:
            occ = occupations.get(sheet['rome']['code_rome'])
            if not occ:
                continue
            if sheet.get('definition'):
                Occupation.objects.filter(pk=occ.pk).update(definition=sheet['definition'][:5000])
            comps = sheet.get('competences') or {}
            seen = set()
            for kind, block in ((OccupationSkill.Kind.KNOW_HOW, comps.get('savoir_faire')),
                                (OccupationSkill.Kind.KNOWLEDGE, comps.get('savoirs')),
                                (OccupationSkill.Kind.SOFT, comps.get('savoir_etre_professionnel'))):
                for item in self._items(block):
                    label = item['libelle'][:300]
                    if label in seen:
                        continue
                    seen.add(label)
                    skill = skills_by_code.get(item.get('code_ogr'))
                    if skill is not None:
                        usage[skill.pk] = usage.get(skill.pk, 0) + 1
                    batch.append(OccupationSkill(occupation=occ, skill=skill, label=label, kind=kind,
                                                 core=item.get('coeur_metier') == 'Principale'))
        OccupationSkill.objects.bulk_create(batch, batch_size=5000)
        # Popularité : compétences les plus citées par les fiches métier.
        for pk, n in usage.items():
            Skill.objects.filter(pk=pk).update(usage_count=n, popular=n >= 25)

    @staticmethod
    def _items(block):
        """Aplatit les blocs ROME (listes d'enjeux / de catégories contenant des `items`)."""
        if not block:
            return
        stack = [block]
        while stack:
            node = stack.pop()
            if isinstance(node, list):
                stack.extend(node)
            elif isinstance(node, dict):
                if 'libelle' in node and 'code_ogr' in node:
                    yield node
                for value in node.values():
                    if isinstance(value, (list, dict)):
                        stack.append(value)



PRODUCT_PATTERNS = [
    re.compile(r"^(?:Progiciels? de gestion|Logiciels?(?: professionnels?)?|Progiciels?|Utilisation (?:du |de )?logiciel)"
               r"\s+((?:[A-Z][\w.+-]*)(?:\s+[A-Z0-9][\w.+-]*){0,2})$"),
    re.compile(r"^Microsoft\s+([A-Z][\w.+-]+)$"),
]


def derive_tool_aliases():
    """Nom court d'un logiciel tiré de son intitulé ROME : « Progiciel de gestion Sage » → « Sage »."""
    created = 0
    for skill in Skill.objects.filter(kind=Skill.Kind.TOOL):
        for pattern in PRODUCT_PATTERNS:
            m = pattern.match(skill.name.strip())
            if not m:
                continue
            for label in {m.group(1), m.group(1).split()[0]} if len(m.group(1).split()[0]) >= 3 else {m.group(1)}:
                key = normalize(label)
                if len(key) >= 3 and not Skill.objects.filter(key=key).exists():
                    _, new = SkillAlias.objects.get_or_create(key=key, defaults={'skill': skill, 'label': label})
                    created += new
    return created
