from django.apps import AppConfig


class NotificationsConfig(AppConfig):
    name = 'kenno.notifications'
    label = 'notifications'

    def ready(self):
        from . import privacy  # noqa: F401  (export / effacement RGPD)
