"""
Jeu de démonstration d'offres d'emploi réalistes (candidat : Accueil, Recherche, détail, matching).

    python manage.py seed_jobs          # crée / met à jour les offres de démo
    python manage.py seed_jobs --purge  # supprime d'abord les offres de démo précédentes

Idempotent : chaque offre a un external_id « seed:… », donc relancer met à jour sans dupliquer.
Les offres sont PUBLIÉES, publiques, rattachées à des entreprises VÉRIFIÉES, avec compétences et
coordonnées de ville réelles (le rayon géographique et le score de matching fonctionnent donc pour de vrai).
"""
import hashlib
import io
from datetime import timedelta

from django.core.management.base import BaseCommand
from django.db import transaction
from django.utils import timezone
from django.utils.text import slugify

from kenno.catalog.models import City, Skill, normalize
from kenno.companies.models import Company, CompanyPhoto
from kenno.core import files
from kenno.core.models import StoredFile
from kenno.jobs.models import Job, JobSkill
from kenno.jobs.search import refresh_search_vectors

# Libellés des photos générées (4 par entreprise) — contenu de démo honnête : visuels générés, pas de vraies photos.
PHOTO_CAPTIONS = ['Nos bureaux', 'L’équipe au travail', 'Espace détente', 'Un moment d’équipe']


def _photo_bytes(company_name: str, caption: str, index: int) -> bytes:
    """Génère un visuel JPEG (dégradé + texte) pour la galerie entreprise. Visuel de démonstration, pas une vraie photo."""
    from PIL import Image, ImageDraw

    w, h = 1200, 800
    # Teinte dérivée du nom + index pour varier d'une photo à l'autre tout en restant cohérent par entreprise.
    base = int(hashlib.sha256(f'{company_name}{index}'.encode()).hexdigest(), 16)
    c1 = ((base >> 16) % 120 + 40, (base >> 8) % 120 + 40, base % 120 + 60)
    c2 = (min(c1[0] + 70, 255), min(c1[1] + 50, 255), min(c1[2] + 90, 255))
    img = Image.new('RGB', (w, h), c1)
    draw = ImageDraw.Draw(img)
    for y in range(h):
        t = y / h
        draw.line([(0, y), (w, y)], fill=tuple(int(c1[k] + (c2[k] - c1[k]) * t) for k in range(3)))
    draw.text((56, h - 120), company_name, fill=(255, 255, 255))
    draw.text((56, h - 90), caption, fill=(235, 235, 245))
    buf = io.BytesIO()
    img.save(buf, format='JPEG', quality=82)
    return buf.getvalue()

COMPANIES = [
    # (slug, name, industry, size, city_insee, description)
    ('n2jsoft', 'N2JSoft', 'Fintech B2B SaaS', '11-50', '75056', 'Éditeur de solutions SaaS pour la finance B2B. Petite équipe produit, forte culture technique.'),
    ('doctolib', 'Doctolib', 'E-santé', '1000+', '75056', 'Plateforme de prise de rendez-vous médicaux et de téléconsultation en Europe.'),
    ('alan', 'Alan', 'Assurance santé', '501-1000', '75056', 'Assurance santé digitale et app de santé. Full remote friendly.'),
    ('ovhcloud', 'OVHcloud', 'Cloud & Infrastructure', '1000+', '59350', 'Leader européen du cloud, data centers et infrastructure.'),
    ('backmarket', 'Back Market', 'E-commerce', '501-1000', '33063', 'Marketplace du reconditionné, présente dans le monde entier.'),
    ('qonto', 'Qonto', 'Fintech', '501-1000', '75056', 'Néobanque pour les entreprises et indépendants.'),
]

# (title, company_slug, city_insee|None, contract, work_mode, exp, smin, smax, salary_label, summary, skills[])
JOBS = [
    ('Développeur Full Stack React / Node.js', 'n2jsoft', '75056', 'cdi', 'hybrid', 'mid', 42000, 52000, '',
     'Rejoignez l’équipe produit pour construire notre SaaS fintech de bout en bout.',
     ['React', 'Node.js', 'TypeScript', 'PostgreSQL', 'Docker', 'REST APIs']),
    ('Développeur Frontend React', 'doctolib', '75056', 'cdi', 'hybrid', 'junior', 38000, 46000, '',
     'Développez des interfaces performantes et accessibles pour des millions de patients.',
     ['React', 'TypeScript', 'HTML5', 'CSS3', 'Redux']),
    ('Alternance Développeur Web', 'n2jsoft', '75056', 'apprenticeship', 'onsite', 'student', None, None, '',
     'Alternance de 12 à 24 mois : apprenez le métier au sein d’une équipe produit soudée.',
     ['JavaScript', 'React', 'PHP', 'Git', 'HTML5']),
    ('Développeur Backend Python / Django', 'alan', None, 'cdi', 'remote', 'mid', 45000, 58000, '',
     'Concevez des APIs robustes pour notre produit d’assurance santé. 100% télétravail.',
     ['Python', 'Django', 'PostgreSQL', 'REST APIs', 'Docker']),
    ('Stage Développeur Full Stack', 'backmarket', '33063', 'internship', 'hybrid', 'student', None, None, 'Gratification de stage',
     'Stage de fin d’études : participez à une vraie feature de bout en bout.',
     ['Vue.js', 'Node.js', 'MongoDB', 'JavaScript']),
    ('Ingénieur DevOps', 'ovhcloud', '59350', 'cdi', 'onsite', 'senior', 50000, 65000, '',
     'Automatisez et fiabilisez une infrastructure cloud à grande échelle.',
     ['Docker', 'Kubernetes', 'Terraform', 'Linux', 'CI/CD']),
    ('Développeur Mobile React Native', 'qonto', '75056', 'cdi', 'hybrid', 'mid', 45000, 55000, '',
     'Construisez l’app bancaire utilisée par des centaines de milliers d’entreprises.',
     ['React Native', 'TypeScript', 'iOS', 'Android']),
    ('Data Engineer', 'doctolib', '75056', 'cdi', 'hybrid', 'senior', 55000, 70000, '',
     'Construisez les pipelines de données qui font tourner nos produits data.',
     ['Python', 'SQL', 'Airflow', 'Spark', 'PostgreSQL']),
    ('Freelance Développeur Symfony', 'n2jsoft', None, 'freelance', 'remote', 'senior', None, None, 'TJM 450–600 €',
     'Mission de 6 mois renouvelable sur une refonte d’API métier.',
     ['PHP', 'Symfony', 'MySQL', 'REST APIs']),
    ('Développeur Java / Spring', 'ovhcloud', '69123', 'cdi', 'hybrid', 'mid', 45000, 55000, '',
     'Développez des services backend critiques pour nos clients cloud.',
     ['Java', 'Spring', 'PostgreSQL', 'Kafka']),
    ('Alternance Data Analyst', 'qonto', '75056', 'apprenticeship', 'hybrid', 'student', None, None, '',
     'Alternance : transformez la donnée en décisions pour les équipes produit et finance.',
     ['SQL', 'Python', 'Tableau', 'Excel']),
    ('Développeur Full Stack Next.js', 'backmarket', '33063', 'cdi', 'remote', 'junior', 38000, 48000, '',
     'Participez à la plateforme du reconditionné en full remote.',
     ['Next.js', 'React', 'Node.js', 'Tailwind CSS']),
    ('Lead Développeur Node.js', 'alan', None, 'cdi', 'remote', 'expert', 65000, 85000, '',
     'Encadrez une squad et dirigez l’architecture de nos microservices.',
     ['Node.js', 'TypeScript', 'AWS', 'Microservices', 'PostgreSQL']),
    ('Stage UI / Intégration Web', 'doctolib', '69123', 'internship', 'onsite', 'student', None, None, 'Gratification de stage',
     'Stage : intégrez des maquettes Figma en composants propres et accessibles.',
     ['Figma', 'HTML5', 'CSS3', 'JavaScript']),
    ('Développeur PHP / Laravel', 'n2jsoft', '44109', 'cdd', 'onsite', 'junior', 34000, 40000, '',
     'CDD de 12 mois pour renforcer l’équipe sur un module client.',
     ['PHP', 'Laravel', 'MySQL', 'Vue.js']),
    ('Ingénieur QA Automatisation', 'qonto', '75056', 'cdi', 'hybrid', 'mid', 42000, 52000, '',
     'Garantissez la qualité de l’app via des tests automatisés de bout en bout.',
     ['Cypress', 'Jest', 'JavaScript', 'CI/CD']),
    ('Développeur Fullstack Django / React', 'alan', '31555', 'cdi', 'hybrid', 'mid', 44000, 54000, '',
     'Rejoignez notre antenne toulousaine sur un produit santé à impact.',
     ['Django', 'React', 'PostgreSQL', 'Docker', 'Python']),
    ('Freelance Frontend Vue.js', 'backmarket', None, 'freelance', 'remote', 'mid', None, None, 'TJM 400–520 €',
     'Mission remote de 4 mois sur une refonte front.',
     ['Vue.js', 'JavaScript', 'Tailwind CSS', 'HTML5']),
]


class Command(BaseCommand):
    help = 'Crée un jeu de démonstration d’offres d’emploi réalistes (publiées).'

    def add_arguments(self, parser):
        parser.add_argument('--purge', action='store_true', help='Supprime les offres de démo existantes d’abord.')

    @transaction.atomic
    def handle(self, *args, **opts):
        if opts.get('purge'):
            deleted, _ = Job.objects.filter(external_id__startswith='seed:').delete()
            self.stdout.write(f'Offres de démo supprimées : {deleted} objets.')

        companies = {}
        for slug, name, industry, size, insee, desc in COMPANIES:
            city = City.objects.filter(insee=insee).first()
            comp, _ = Company.objects.update_or_create(
                slug=slug,
                defaults={'name': name, 'industry': industry, 'size': size, 'city': city,
                          'description': desc, 'status': Company.Status.VERIFIED})
            companies[slug] = comp

        # Galerie photos par entreprise : régénérée à chaque passage (idempotent), anciens fichiers nettoyés.
        photo_count = 0
        for comp in companies.values():
            old_file_ids = list(comp.photos.values_list('file_id', flat=True))
            comp.photos.all().delete()
            StoredFile.objects.filter(id__in=old_file_ids).delete()
            for idx, caption in enumerate(PHOTO_CAPTIONS):
                stored = files.store_bytes(
                    _photo_bytes(comp.name, caption, idx),
                    name=f'{comp.slug}-photo-{idx + 1}.jpg', mime='image/jpeg', purpose='company_photo')
                CompanyPhoto.objects.create(company=comp, file=stored, caption=caption, order=idx)
                photo_count += 1

        skills_by_key = {s.key: s for s in Skill.objects.all()}
        now = timezone.now()
        touched = []
        for i, (title, cslug, insee, contract, mode, exp, smin, smax, slabel, summary, skills) in enumerate(JOBS):
            city = City.objects.filter(insee=insee).first() if insee else None
            comp = companies[cslug]
            loc = city.name if city else ('Télétravail' if mode == 'remote' else comp.city.name if comp.city else 'France')
            job, _ = Job.objects.update_or_create(
                external_id=f'seed:{slugify(title)}-{cslug}',
                provider=None,
                defaults={
                    'company': comp, 'title': title, 'summary': summary,
                    'description_text': summary + '\n\nOffre de démonstration Kenno pour tester la recherche et le matching.',
                    'contract_type': contract, 'work_mode': mode, 'experience_level': exp,
                    'city': city, 'location_label': loc, 'country': 'FR',
                    'latitude': city.latitude if city else None, 'longitude': city.longitude if city else None,
                    'salary_min': smin, 'salary_max': smax,
                    'salary_period': 'year' if smin else '', 'salary_currency': 'EUR', 'salary_label': slabel,
                    'status': Job.Status.PUBLISHED, 'visibility': Job.Visibility.PUBLIC,
                    'apply_method': Job.ApplyMethod.INTERNAL, 'flag': 'ok',
                    'top': i < 3,
                    'published_at': now - timedelta(days=i),   # échelonné pour varier la fraîcheur
                },
            )
            job.skills.all().delete()
            JobSkill.objects.bulk_create([
                JobSkill(job=job, label=lbl, skill=skills_by_key.get(normalize(lbl)), required=(k < 3))
                for k, lbl in enumerate(skills)
            ])
            touched.append(job.pk)

        refresh_search_vectors(touched)
        self.stdout.write(self.style.SUCCESS(
            f'Seed terminé : {len(companies)} entreprises vérifiées, {len(touched)} offres publiées avec compétences, '
            f'{photo_count} photos de galerie.'))
