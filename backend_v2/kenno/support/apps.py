from django.apps import AppConfig


class SupportConfig(AppConfig):
    name = 'kenno.support'
    label = 'support'

    def ready(self):
        from . import privacy  # noqa: F401  (export / effacement RGPD)
