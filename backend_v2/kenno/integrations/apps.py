from django.apps import AppConfig


class IntegrationsConfig(AppConfig):
    name = 'kenno.integrations'
    label = 'integrations'

    def ready(self):
        from . import privacy  # noqa: F401  (export / effacement RGPD)
