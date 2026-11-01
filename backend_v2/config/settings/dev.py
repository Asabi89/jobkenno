from .base import *  # noqa: F401,F403
from .base import REST_FRAMEWORK, REDIS_URL

DEBUG = True
ALLOWED_HOSTS = ['*']
CORS_ALLOW_ALL_ORIGINS = True
REST_FRAMEWORK = {**REST_FRAMEWORK, 'DEFAULT_RENDERER_CLASSES': (
    'rest_framework.renderers.JSONRenderer', 'rest_framework.renderers.BrowsableAPIRenderer')}

# Utilise LocMemCache et InMemoryChannelLayer en dev si Redis n'est pas joignable
try:
    import redis
    _r = redis.from_url(REDIS_URL, socket_connect_timeout=0.2)
    _r.ping()
except Exception:
    CACHES = {'default': {'BACKEND': 'django.core.cache.backends.locmem.LocMemCache'}}
    CHANNEL_LAYERS = {'default': {'BACKEND': 'channels.layers.InMemoryChannelLayer'}}
