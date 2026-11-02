"""
WebSocket `/ws/v1/events/?token=<jeton d'accès>` : l'app y reçoit ses évènements en temps réel.
Messages envoyés au client : {"event": "message.created", "data": {...}}. Le client peut envoyer {"type": "ping"}.
"""
from urllib.parse import parse_qs

from channels.db import database_sync_to_async
from channels.generic.websocket import AsyncJsonWebsocketConsumer
from django.contrib.auth.models import AnonymousUser

from .realtime import group_for


@database_sync_to_async
def user_from_token(token):
    from rest_framework_simplejwt.authentication import JWTAuthentication
    from rest_framework_simplejwt.exceptions import InvalidToken, TokenError
    auth = JWTAuthentication()
    try:
        user = auth.get_user(auth.get_validated_token(token))
    except (InvalidToken, TokenError, Exception):
        return AnonymousUser()
    return user if user.is_active and user.email_verified else AnonymousUser()


class JWTQueryAuthMiddleware:
    """Authentifie la connexion WebSocket avec le jeton d'accès passé en paramètre `token`."""

    def __init__(self, inner):
        self.inner = inner

    async def __call__(self, scope, receive, send):
        token = parse_qs(scope.get('query_string', b'').decode()).get('token', [''])[0]
        scope['user'] = await user_from_token(token) if token else AnonymousUser()
        return await self.inner(scope, receive, send)


class EventsConsumer(AsyncJsonWebsocketConsumer):
    async def connect(self):
        user = self.scope.get('user')
        if not user or not user.is_authenticated:
            await self.close(code=4401)
            return
        self.group = group_for(user.id)
        await self.channel_layer.group_add(self.group, self.channel_name)
        await self.accept()
        await self.send_json({'event': 'connected', 'data': {}})

    async def disconnect(self, code):
        if hasattr(self, 'group'):
            await self.channel_layer.group_discard(self.group, self.channel_name)

    async def receive_json(self, content, **kwargs):
        if content.get('type') == 'ping':
            await self.send_json({'event': 'pong', 'data': {}})

    async def push_event(self, message):
        await self.send_json({'event': message['event'], 'data': message['data']})
