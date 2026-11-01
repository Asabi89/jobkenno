from .base import *  # noqa: F401,F403
from .base import REST_FRAMEWORK

DEBUG = False
ALLOWED_HOSTS = ['*']
EMAIL_BACKEND = 'django.core.mail.backends.locmem.EmailBackend'
# Tâches exécutées immédiatement (et erreurs remontées) ; ni Redis ni worker en test.
CELERY_TASK_ALWAYS_EAGER = True
CELERY_TASK_EAGER_PROPAGATES = True
CACHES = {'default': {'BACKEND': 'django.core.cache.backends.locmem.LocMemCache'}}
CHANNEL_LAYERS = {'default': {'BACKEND': 'channels.layers.InMemoryChannelLayer'}}
PASSWORD_HASHERS = ['django.contrib.auth.hashers.MD5PasswordHasher']   # tests rapides uniquement
REST_FRAMEWORK = {**REST_FRAMEWORK, 'DEFAULT_THROTTLE_CLASSES': ()}
GOOGLE_OAUTH_CLIENT_IDS = ['test-google-client']
APPLE_OAUTH_CLIENT_IDS = ['test.apple.client']
LINKEDIN_CLIENT_ID = 'test-linkedin'
LINKEDIN_CLIENT_SECRET = 'test-linkedin-secret'
