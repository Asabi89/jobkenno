from django.apps import AppConfig


class CandidatesConfig(AppConfig):
    name = 'kenno.candidates'
    label = 'candidates'

    def ready(self):
        from . import privacy  # noqa: F401  (export / effacement RGPD)
