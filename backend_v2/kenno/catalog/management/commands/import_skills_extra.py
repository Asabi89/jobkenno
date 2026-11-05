"""
Compétences hors ROME :
- technologies (catalogue Kenno + logos officiels dans static/tech_logos) ;
- langues (noms français issus de la base de langues de Django / CLDR).
Les variantes d'écriture d'une technologie (« React.js », « ReactJS ») deviennent des synonymes.
"""
import json
from pathlib import Path

from django.conf.locale import LANG_INFO
from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import translation

from kenno.catalog.models import Skill, SkillAlias, normalize

DATA = Path(__file__).resolve().parents[2] / 'data' / 'tech_skills.json'


def variants(name):
    """Écritures courantes d'un nom de technologie (règles de forme, aucun synonyme inventé)."""
    out = {name}
    low = name.lower()
    for suffix in ('.js', 'js'):
        if low.endswith(suffix) and len(name) > len(suffix) + 1:
            base = name[: -len(suffix)].rstrip('. ')
            out |= {base, f'{base}.js', f'{base}js', f'{base} js'}
    if ' ' in name:
        out.add(name.replace(' ', ''))
    return out


class Command(BaseCommand):
    help = 'Importe les technologies (avec logos) et les langues.'

    @transaction.atomic
    def handle(self, *args, **opts):
        tech = json.loads(DATA.read_text(encoding='utf-8'))
        n_tech = n_alias = 0
        for t in tech:
            skill = Skill.objects.filter(key=normalize(t['name'])).first() or Skill(name=t['name'])
            skill.name, skill.kind, skill.category = t['name'], Skill.Kind.TECH, t['category']
            skill.popular, skill.logo_path, skill.source = t['popular'], t['logo_path'], 'kenno'
            skill.save()
            n_tech += 1
            for v in variants(t['name']):
                key = normalize(v)
                if key and key != skill.key and not Skill.objects.filter(key=key).exists():
                    _, created = SkillAlias.objects.get_or_create(key=key, defaults={'skill': skill, 'label': v})
                    n_alias += created

        n_lang = 0
        with translation.override('fr'):
            seen = set()
            for code, info in LANG_INFO.items():
                if 'name' not in info or ('-' in code and code != 'zh-hans'):
                    continue
                label = str(translation.gettext(info['name']))
                label = label[:1].upper() + label[1:]
                key = normalize(label)
                if key in seen:
                    continue
                seen.add(key)
                Skill.objects.update_or_create(key=key, defaults={
                    'name': label, 'kind': Skill.Kind.LANGUAGE, 'category': 'Langue', 'source': 'iso',
                    'popular': code in ('en', 'fr', 'es', 'de', 'it', 'pt', 'ar', 'zh-hans', 'ja', 'ru')})
                n_lang += 1
        self.stdout.write(self.style.SUCCESS(f'{n_tech} technologies ({n_alias} variantes), {n_lang} langues.'))
