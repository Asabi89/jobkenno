from pathlib import Path

from django.core.management.base import BaseCommand
from django.test import RequestFactory

from kenno.web.errors import ERRORS, SPECIAL_PAGES, _render_error


class Command(BaseCommand):
    help = 'Exporte les pages HTML pour le proxy, même quand Django est indisponible.'

    def add_arguments(self, parser):
        parser.add_argument('--output', type=Path, required=True)

    def handle(self, *args, **options):
        output = options['output']
        output.mkdir(parents=True, exist_ok=True)
        request = RequestFactory().get('/offres/')
        for key in (*ERRORS, *SPECIAL_PAGES):
            status = key if isinstance(key, int) else 503 if key == 'maintenance' else 200
            response = _render_error(request, key, status)
            (output / f'{key}.html').write_bytes(response.content)
        self.stdout.write(self.style.SUCCESS(f'{len(ERRORS) + len(SPECIAL_PAGES)} pages exportées.'))
