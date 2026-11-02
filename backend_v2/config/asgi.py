"""Point d'entrée ASGI : HTTP (API Django) + WebSocket temps réel (Channels), servis par uvicorn."""
import os

from config.env import load_env

load_env()
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings.dev')

from django.core.asgi import get_asgi_application  # noqa: E402

django_asgi = get_asgi_application()

from channels.routing import ProtocolTypeRouter, URLRouter  # noqa: E402
from channels.security.websocket import AllowedHostsOriginValidator  # noqa: E402
from django.urls import path  # noqa: E402

from kenno.core.consumers import EventsConsumer, JWTQueryAuthMiddleware  # noqa: E402

application = ProtocolTypeRouter({
    'http': django_asgi,
    'websocket': AllowedHostsOriginValidator(JWTQueryAuthMiddleware(URLRouter([
        path('ws/v1/events/', EventsConsumer.as_asgi()),
    ]))),
})
