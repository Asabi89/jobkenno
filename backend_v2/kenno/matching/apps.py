from django.apps import AppConfig


class MatchingConfig(AppConfig):
    name = 'kenno.matching'
    label = 'matching'

    def ready(self):
        from . import privacy  # noqa: F401  (export / effacement RGPD)
