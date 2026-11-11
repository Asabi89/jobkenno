from django.apps import AppConfig


class ApplicationsConfig(AppConfig):
    name = 'kenno.applications'
    label = 'applications'

    def ready(self):
        from . import privacy  # noqa: F401  (export / effacement RGPD)
        from . import badges  # noqa: F401  (pastilles)
