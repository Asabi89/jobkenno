from django.apps import AppConfig


class MessagingConfig(AppConfig):
    name = 'kenno.messaging'
    label = 'messaging'

    def ready(self):
        from . import privacy  # noqa: F401  (export / effacement RGPD)
        from . import badges  # noqa: F401  (pastilles)
