"""Import des communes françaises (geo.api.gouv.fr) avec coordonnées : autocomplétion et rayon de recherche."""
import requests
from django.core.management.base import BaseCommand
from django.db import transaction

from kenno.catalog.models import City, normalize

URL = ('https://geo.api.gouv.fr/communes?fields=nom,code,codesPostaux,codeDepartement,codeRegion,centre,population'
       '&format=json')


class Command(BaseCommand):
    help = 'Importe les ~35 000 communes françaises géolocalisées.'

    def handle(self, *args, **opts):
        resp = requests.get(URL, timeout=180)
        resp.raise_for_status()
        rows = resp.json()
        existing = {c.insee: c for c in City.objects.all()}
        new, changed = [], []
        for r in rows:
            lng, lat = (r.get('centre') or {}).get('coordinates', [None, None])
            values = {'name': r['nom'], 'postal_codes': r.get('codesPostaux', []),
                      'department': r.get('codeDepartement', '') or '', 'region': r.get('codeRegion', '') or '',
                      'latitude': lat, 'longitude': lng, 'population': r.get('population') or 0,
                      'key': normalize(r['nom'])}
            city = existing.get(r['code'])
            if city is None:
                new.append(City(insee=r['code'], **values))
            else:
                for k, v in values.items():
                    setattr(city, k, v)
                changed.append(city)
        with transaction.atomic():
            City.objects.bulk_create(new, batch_size=5000)
            City.objects.bulk_update(changed, ['name', 'postal_codes', 'department', 'region', 'latitude',
                                               'longitude', 'population', 'key'], batch_size=5000)
        self.stdout.write(self.style.SUCCESS(f'{len(new)} communes créées, {len(changed)} mises à jour.'))
