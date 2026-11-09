# Les 18 fournisseurs d'offres (activables depuis la console admin) et deux pages carrière d'entreprises
# françaises vérifiées (Doctolib sur Greenhouse, Alan sur Ashby), modifiables par l'admin.
from django.db import migrations

PROVIDERS = [
    # code, nom, famille, clé requise, intervalle (min), attribution, url d'attribution
    ('france_travail', 'France Travail', 'france', True, 60, 'Offres France Travail', 'https://www.francetravail.fr'),
    ('adzuna', 'Adzuna', 'france', True, 120, 'Offres via Adzuna', 'https://www.adzuna.fr'),
    ('jooble', 'Jooble', 'france', True, 180, 'Offres via Jooble', 'https://fr.jooble.org'),
    ('arbeitnow', 'Arbeitnow', 'remote', False, 240, 'Arbeitnow', 'https://www.arbeitnow.com'),
    ('remotive', 'Remotive', 'remote', False, 360, 'Offre publiée sur Remotive', 'https://remotive.com'),
    ('remoteok', 'Remote OK', 'remote', False, 360, 'Offre publiée sur Remote OK', 'https://remoteok.com'),
    ('jobicy', 'Jobicy', 'remote', False, 360, 'Offre publiée sur Jobicy', 'https://jobicy.com'),
    ('himalayas', 'Himalayas', 'remote', False, 360, 'Offre publiée sur Himalayas', 'https://himalayas.app'),
    ('workingnomads', 'Working Nomads', 'remote', False, 360, 'Offre publiée sur Working Nomads',
     'https://www.workingnomads.com'),
    ('weworkremotely', 'We Work Remotely', 'remote', False, 360, 'Offre publiée sur We Work Remotely',
     'https://weworkremotely.com'),
    ('themuse', 'The Muse', 'remote', False, 720, 'Offre publiée sur The Muse', 'https://www.themuse.com'),
    ('greenhouse', 'Greenhouse', 'ats', False, 360, '', ''),
    ('lever', 'Lever', 'ats', False, 360, '', ''),
    ('ashby', 'Ashby', 'ats', False, 360, '', ''),
    ('smartrecruiters', 'SmartRecruiters', 'ats', False, 720, '', ''),
    ('workable', 'Workable', 'ats', False, 360, '', ''),
    ('recruitee', 'Recruitee', 'ats', False, 360, '', ''),
    ('teamtailor', 'Teamtailor', 'ats', False, 360, '', ''),
]
BOARDS = [('greenhouse', 'doctolib', 'Doctolib'), ('ashby', 'alan', 'Alan')]


def add_providers(apps, schema_editor):
    Provider = apps.get_model('jobs', 'Provider')
    ProviderBoard = apps.get_model('jobs', 'ProviderBoard')
    for code, name, family, key, interval, attribution, url in PROVIDERS:
        Provider.objects.update_or_create(code=code, defaults={
            'name': name, 'family': family, 'requires_key': key, 'sync_interval_minutes': interval,
            'attribution': attribution, 'attribution_url': url})
    for code, board, company in BOARDS:
        ProviderBoard.objects.get_or_create(provider=Provider.objects.get(code=code), board=board,
                                            defaults={'company_name': company})


class Migration(migrations.Migration):

    dependencies = [
        ('jobs', '0003_alter_job_country'),
    ]

    operations = [
        migrations.RunPython(add_providers, migrations.RunPython.noop),
    ]
