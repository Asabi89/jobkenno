"""Réglages communs du backend Kenno v2. Aucun secret ici : tout vient de `.env` / de l'environnement."""
from datetime import timedelta

from config.env import BASE_DIR, env, env_bool, env_int, env_list, load_env

load_env()

SECRET_KEY = env('DJANGO_SECRET_KEY')
if not SECRET_KEY:
    raise RuntimeError('DJANGO_SECRET_KEY manquant (fichier .env).')
DEBUG = False
ALLOWED_HOSTS = env_list('DJANGO_ALLOWED_HOSTS', ['localhost', '127.0.0.1'])

INSTALLED_APPS = [
    'django.contrib.admin',
    'django.contrib.auth',
    'django.contrib.contenttypes',
    'django.contrib.sessions',
    'django.contrib.messages',
    'django.contrib.postgres',
    'django.contrib.staticfiles',
    'rest_framework',
    'rest_framework_simplejwt.token_blacklist',
    'corsheaders',
    'django_filters',
    'django_countries',
    'drf_spectacular',
    'channels',
    'kenno.core',
    'kenno.accounts',
    'kenno.catalog',
    'kenno.companies',
    'kenno.ai',
    'kenno.candidates',
    'kenno.jobs',
    'kenno.matching',
    'kenno.notifications',
    'kenno.applications',
    'kenno.messaging',
    'kenno.support',
    'kenno.integrations',
    'kenno.web',
    'kenno.recruit_web',
    'kenno.console_web',
]

MIDDLEWARE = [
    'corsheaders.middleware.CorsMiddleware',
    'django.middleware.security.SecurityMiddleware',
    'whitenoise.middleware.WhiteNoiseMiddleware',
    'kenno.web.errors.browser_errors',
    'kenno.web.discovery.discovery_headers',
    'django.contrib.sessions.middleware.SessionMiddleware',
    'django.middleware.common.CommonMiddleware',
    'django.middleware.csrf.CsrfViewMiddleware',
    'django.contrib.auth.middleware.AuthenticationMiddleware',
    'django.contrib.messages.middleware.MessageMiddleware',
    'django.middleware.clickjacking.XFrameOptionsMiddleware',
]

ROOT_URLCONF = 'config.urls'
WSGI_APPLICATION = 'config.wsgi.application'
ASGI_APPLICATION = 'config.asgi.application'

TEMPLATES = [{
    'BACKEND': 'django.template.backends.django.DjangoTemplates',
    'DIRS': [BASE_DIR / 'templates'],
    'APP_DIRS': True,
    'OPTIONS': {
        'context_processors': [
            'django.template.context_processors.request',
            'django.contrib.auth.context_processors.auth',
            'django.contrib.messages.context_processors.messages',
            'kenno.web.context_processors.kenno_web_context',
        ]
    },
}]

DATABASES = {
    'default': {
        'ENGINE': 'django.db.backends.postgresql',
        'NAME': env('POSTGRES_DB', 'kenno_v2'),
        'USER': env('POSTGRES_USER', 'kenno'),
        'PASSWORD': env('POSTGRES_PASSWORD', ''),
        'HOST': env('POSTGRES_HOST', 'localhost'),
        'PORT': env('POSTGRES_PORT', '5432'),
        'CONN_MAX_AGE': env_int('POSTGRES_CONN_MAX_AGE', 60),
        'ATOMIC_REQUESTS': False,
    }
}
DEFAULT_AUTO_FIELD = 'django.db.models.BigAutoField'
AUTH_USER_MODEL = 'accounts.User'
AUTH_PASSWORD_VALIDATORS = [
    {'NAME': 'django.contrib.auth.password_validation.UserAttributeSimilarityValidator'},
    {'NAME': 'django.contrib.auth.password_validation.MinimumLengthValidator', 'OPTIONS': {'min_length': 8}},
    {'NAME': 'django.contrib.auth.password_validation.CommonPasswordValidator'},
    {'NAME': 'django.contrib.auth.password_validation.NumericPasswordValidator'},
]

# Argon2id en tête (moderne, résistant à la mémoire, et bien plus rapide que le PBKDF2 1,2M par défaut de
# Django qui prenait ~8 s/connexion). PBKDF2 reste présent pour vérifier les anciens hachages ; ils se
# re-hachent en Argon2 à la première connexion réussie.
PASSWORD_HASHERS = [
    'kenno.accounts.hashers.KennoArgon2PasswordHasher',
    'django.contrib.auth.hashers.PBKDF2PasswordHasher',
    'django.contrib.auth.hashers.PBKDF2SHA1PasswordHasher',
    'django.contrib.auth.hashers.BCryptSHA256PasswordHasher',
]

LANGUAGE_CODE = 'fr-fr'
TIME_ZONE = 'UTC'
USE_I18N = True
USE_TZ = True
DISPLAY_TIME_ZONE = env('DISPLAY_TIME_ZONE', 'Europe/Paris')

STATIC_URL = '/static/'
STATIC_ROOT = BASE_DIR / 'staticfiles'
STATICFILES_DIRS = [BASE_DIR / 'static']
# Fichiers privés : jamais servis directement, uniquement via URL signée (kenno.core.files).
PRIVATE_MEDIA_ROOT = BASE_DIR / env('PRIVATE_MEDIA_DIR', 'private_media')
FILE_URL_TTL_SECONDS = env_int('FILE_URL_TTL_SECONDS', 15 * 60)

REST_FRAMEWORK = {
    'DEFAULT_AUTHENTICATION_CLASSES': ('kenno.accounts.api.authentication.VerifiedEmailJWTAuthentication',),
    'DEFAULT_PERMISSION_CLASSES': ('rest_framework.permissions.IsAuthenticated',),
    'DEFAULT_PAGINATION_CLASS': 'kenno.core.api.pagination.Pagination',
    'DEFAULT_FILTER_BACKENDS': ('django_filters.rest_framework.DjangoFilterBackend',),
    'DEFAULT_THROTTLE_CLASSES': ('rest_framework.throttling.ScopedRateThrottle',),
    'DEFAULT_THROTTLE_RATES': {
        'auth': env('THROTTLE_AUTH', '20/min'),
        'email_code': env('THROTTLE_EMAIL_CODE', '6/hour'),
        'contact': env('THROTTLE_CONTACT', '5/hour'),
        'ai': env('THROTTLE_AI', '30/hour'),
        'upload': env('THROTTLE_UPLOAD', '60/hour'),
        'city_suggestions': env('THROTTLE_CITY_SUGGESTIONS', '90/hour'),
    },
    'EXCEPTION_HANDLER': 'kenno.core.api.errors.exception_handler',
    'DEFAULT_SCHEMA_CLASS': 'drf_spectacular.openapi.AutoSchema',
    'NON_FIELD_ERRORS_KEY': 'non_field_errors',
}

SIMPLE_JWT = {
    'ACCESS_TOKEN_LIFETIME': timedelta(minutes=env_int('JWT_ACCESS_MINUTES', 15)),
    'REFRESH_TOKEN_LIFETIME': timedelta(days=env_int('JWT_REFRESH_DAYS', 30)),
    'ROTATE_REFRESH_TOKENS': True,
    'BLACKLIST_AFTER_ROTATION': True,
    'UPDATE_LAST_LOGIN': True,
    'AUTH_HEADER_TYPES': ('Bearer',),
    'USER_ID_FIELD': 'id',
    'USER_ID_CLAIM': 'user_id',
}

SPECTACULAR_SETTINGS = {
    'TITLE': 'Kenno API',
    'DESCRIPTION': "API Kenno v2 — candidat, recruteur, administration.",
    'VERSION': '2.0.0',
    'SERVE_INCLUDE_SCHEMA': False,
    'COMPONENT_SPLIT_REQUEST': True,
    'SCHEMA_PATH_PREFIX': r'/api/v1',
    'ENUM_NAME_OVERRIDES': {
        'AccountRoleEnum': 'kenno.accounts.models.User.Role',
        'TeamRoleEnum': 'kenno.companies.models.Membership.Role',
        'EducationLevelEnum': 'kenno.catalog.constants.EducationLevel',
        'WorkModeEnum': 'kenno.catalog.constants.WorkMode',
        'ContractTypeEnum': 'kenno.catalog.constants.ContractType',
        'ApplyMethodEnum': 'kenno.jobs.models.Job.ApplyMethod',
        'JobStatusEnum': 'kenno.jobs.models.Job.Status',
        'ApplicationStatusEnum': 'kenno.applications.models.Application.Status',
        'NotificationTypeEnum': 'kenno.notifications.models.Notification.Type',
        'LegalSlugEnum': 'kenno.support.models.LegalDocument.Slug',
        'TicketTopicEnum': 'kenno.support.models.SupportTicket.Topic',
        'InterviewModeEnum': 'kenno.applications.models.Interview.Mode',
        'JobReportReasonEnum': 'kenno.jobs.models.JobReport.Reason',
        'AIMethodEnum': 'kenno.ai.client.AI_METHODS',
        'SignupRoleEnum': [('candidate', 'Candidat'), ('recruiter', 'Recruteur')],
    },
}

CORS_ALLOWED_ORIGINS = env_list('CORS_ALLOWED_ORIGINS', ['http://localhost:8081', 'http://127.0.0.1:8081'])
CSRF_TRUSTED_ORIGINS = env_list(
    'CSRF_TRUSTED_ORIGINS',
    ['http://localhost:8001', 'http://127.0.0.1:8001', 'http://localhost:8000', 'http://127.0.0.1:8000'],
)

# E-mail (SMTP réel ; en dev on peut basculer sur la console via EMAIL_BACKEND).
EMAIL_BACKEND = env('EMAIL_BACKEND', 'django.core.mail.backends.smtp.EmailBackend')
EMAIL_HOST = env('EMAIL_HOST', '')
EMAIL_PORT = env_int('EMAIL_PORT', 587)
EMAIL_USE_TLS = env_bool('EMAIL_USE_TLS', True)
EMAIL_HOST_USER = env('EMAIL_HOST_USER', '')
EMAIL_HOST_PASSWORD = (env('EMAIL_HOST_PASSWORD', '') or '').replace(' ', '')
EMAIL_TIMEOUT = 20
DEFAULT_FROM_EMAIL = env('DEFAULT_FROM_EMAIL', 'Kenno <no-reply@kenno.local>')
SUPPORT_EMAIL = env('SUPPORT_EMAIL', 'support@kenno.fr')
# Canaux de contact réellement ouverts. Vide = canal non proposé (le client masque la tuile).
SUPPORT_PHONE = env('SUPPORT_PHONE', '')
SUPPORT_HOURS = env('SUPPORT_HOURS', 'Lun. – Ven. 9h – 18h (CET)')

# Métier
FRONTEND_URL = env('FRONTEND_URL', 'http://localhost:8081')
# Adresse publique de l'API (liens de fichiers signés envoyés par e-mail).
API_PUBLIC_URL = env('API_PUBLIC_URL', 'http://localhost:8000')
SEO_PUBLIC_ORIGIN = (env('SEO_PUBLIC_ORIGIN', '') or '').rstrip('/')
SEO_INDEXING_ENABLED = env_bool('SEO_INDEXING_ENABLED', False)
EMAIL_CODE_TTL_MINUTES = env_int('EMAIL_CODE_TTL_MINUTES', 15)
EMAIL_CODE_MAX_ATTEMPTS = env_int('EMAIL_CODE_MAX_ATTEMPTS', 5)
MFA_TRUST_DAYS = env_int('MFA_TRUST_DAYS', 3)
ACCOUNT_DELETION_GRACE_DAYS = env_int('ACCOUNT_DELETION_GRACE_DAYS', 30)
FIELD_ENCRYPTION_KEY = env('FIELD_ENCRYPTION_KEY', '')

# OAuth : identifiants clients autorisés (audience des id_token), séparés par des virgules.
GOOGLE_OAUTH_CLIENT_IDS = env_list('GOOGLE_OAUTH_CLIENT_IDS')
APPLE_OAUTH_CLIENT_IDS = env_list('APPLE_OAUTH_CLIENT_IDS')
LINKEDIN_CLIENT_ID = env('LINKEDIN_CLIENT_ID', '')
LINKEDIN_CLIENT_SECRET = env('LINKEDIN_CLIENT_SECRET', '')
# Outils connectés (échange du code côté serveur) : client « Web » Google et application Microsoft Entra.
GOOGLE_WEB_CLIENT_ID = env('GOOGLE_WEB_CLIENT_ID', '')
GOOGLE_WEB_CLIENT_SECRET = env('GOOGLE_WEB_CLIENT_SECRET', '')
MICROSOFT_CLIENT_ID = env('MICROSOFT_CLIENT_ID', '')
MICROSOFT_CLIENT_SECRET = env('MICROSOFT_CLIENT_SECRET', '')

# ------------------------------------------------------------------ Redis : courtier, cache, temps réel
REDIS_URL = env('REDIS_URL', 'redis://localhost:6379/0')

CACHES = {'default': {'BACKEND': 'django.core.cache.backends.redis.RedisCache', 'LOCATION': REDIS_URL,
                      'KEY_PREFIX': 'kenno', 'TIMEOUT': 300,
                      'OPTIONS': {'socket_connect_timeout': 2, 'socket_timeout': 2}}}

# ------------------------------------------------------------------ Celery
from kombu import Queue  # noqa: E402

CELERY_BROKER_URL = env('CELERY_BROKER_URL', REDIS_URL)
CELERY_RESULT_BACKEND = None
CELERY_TASK_IGNORE_RESULT = True
CELERY_TASK_SERIALIZER = 'json'
CELERY_ACCEPT_CONTENT = ['json']
CELERY_TIMEZONE = 'UTC'
CELERY_TASK_DEFAULT_QUEUE = 'default'
CELERY_TASK_QUEUES = [Queue('default'), Queue('mail'), Queue('sync'), Queue('ai')]
CELERY_TASK_ROUTES = {
    'kenno.core.tasks.*': {'queue': 'mail'},
    'kenno.notifications.tasks.*': {'queue': 'mail'},
    'kenno.jobs.tasks.sync_provider': {'queue': 'sync'},
    'kenno.ai.tasks.*': {'queue': 'ai'},
    'kenno.candidates.tasks.extract_*': {'queue': 'ai'},
}
# Fiabilité : une tâche n'est acquittée qu'une fois finie ; si le worker meurt, elle est rejouée ailleurs.
CELERY_TASK_ACKS_LATE = True
CELERY_TASK_REJECT_ON_WORKER_LOST = True
CELERY_WORKER_PREFETCH_MULTIPLIER = 1
CELERY_TASK_SOFT_TIME_LIMIT = env_int('CELERY_SOFT_TIME_LIMIT', 120)
CELERY_TASK_TIME_LIMIT = env_int('CELERY_TIME_LIMIT', 180)
CELERY_BROKER_CONNECTION_RETRY_ON_STARTUP = True
CELERY_BROKER_TRANSPORT_OPTIONS = {'visibility_timeout': 3600}
CELERY_WORKER_SEND_TASK_EVENTS = True     # visibles dans Flower
CELERY_TASK_SEND_SENT_EVENT = True
# Tâches planifiées (Celery Beat) : chaque domaine ajoute les siennes ici.
CELERY_BEAT_SCHEDULE = {
    'core-relay-outbox': {'task': 'kenno.core.tasks.relay_outbox', 'schedule': 30.0},
    'core-purge-outbox': {'task': 'kenno.core.tasks.purge_outbox', 'schedule': 24 * 3600.0},
    'accounts-erase-due': {'task': 'kenno.accounts.tasks.erase_due_accounts', 'schedule': 6 * 3600.0},
    'jobs-sync-due': {'task': 'kenno.jobs.tasks.sync_due_providers', 'schedule': 15 * 60.0},
    'jobs-expire': {'task': 'kenno.jobs.tasks.expire_jobs', 'schedule': 6 * 3600.0},
    'matching-job-alerts': {'task': 'kenno.matching.tasks.run_job_alerts', 'schedule': 15 * 60.0},
    'integrations-sync-mail': {'task': 'kenno.integrations.tasks.sync_all_accounts', 'schedule': 30 * 60.0},
    'applications-interview-reminders': {'task': 'kenno.applications.tasks.send_interview_reminders',
                                         'schedule': 15 * 60.0},
}

# ------------------------------------------------------------------ Temps réel (WebSocket)
CHANNEL_LAYERS = {'default': {'BACKEND': 'channels_redis.core.RedisChannelLayer',
                              'CONFIG': {'hosts': [REDIS_URL], 'capacity': 1500, 'expiry': 30}}}

# Disjoncteur des services externes : nombre d'échecs avant ouverture, durée d'ouverture (s).
CIRCUIT_FAILURE_THRESHOLD = env_int('CIRCUIT_FAILURE_THRESHOLD', 5)
CIRCUIT_OPEN_SECONDS = env_int('CIRCUIT_OPEN_SECONDS', 120)

LOGGING = {
    'version': 1,
    'disable_existing_loggers': False,
    'formatters': {'plain': {'format': '%(asctime)s %(levelname)s %(name)s: %(message)s'}},
    'handlers': {'console': {'class': 'logging.StreamHandler', 'formatter': 'plain'}},
    'root': {'handlers': ['console'], 'level': 'INFO'},
}

# Notifications push (Expo). Facultatif : jeton d'accès si la sécurité renforcée est activée chez Expo.
EXPO_ACCESS_TOKEN = env('EXPO_ACCESS_TOKEN', '')

# ------------------------------------------------------------------ IA (DeepSeek, API compatible OpenAI)
DEEPSEEK_API_KEY = env('DEEPSEEK_API_KEY', '')
DEEPSEEK_BASE_URL = env('DEEPSEEK_BASE_URL', 'https://api.deepseek.com')
DEEPSEEK_MODEL = env('DEEPSEEK_MODEL', 'deepseek-chat')
AI_DAILY_QUOTA_PER_USER = env_int('AI_DAILY_QUOTA_PER_USER', 40)

# ------------------------------------------------------------------ Fournisseurs d'offres (clés gratuites)
def _load_france_travail_from_enviro():
    enviro_dir = BASE_DIR / 'enviro'
    if not enviro_dir.is_dir():
        return '', ''
    import json
    for path in sorted(enviro_dir.glob('identifiants_*.json'), reverse=True):
        try:
            data = json.loads(path.read_text(encoding='utf-8'))
            cid = data.get('Identifiant client') or data.get('client_id') or ''
            sec = data.get('Clé secrète') or data.get('client_secret') or ''
            if cid and sec:
                return cid.strip(), sec.strip()
        except Exception:
            continue
    return '', ''

_ft_id, _ft_secret = _load_france_travail_from_enviro()
FRANCE_TRAVAIL_CLIENT_ID = env('FRANCE_TRAVAIL_CLIENT_ID', _ft_id)
FRANCE_TRAVAIL_CLIENT_SECRET = env('FRANCE_TRAVAIL_CLIENT_SECRET', _ft_secret)
ADZUNA_APP_ID = env('ADZUNA_APP_ID', '')
ADZUNA_APP_KEY = env('ADZUNA_APP_KEY', '')
JOOBLE_API_KEY = env('JOOBLE_API_KEY', '')
GOOGLE_PLACES_API_KEY = env('GOOGLE_PLACES_API_KEY', '')
# Une offre importée qui n'est plus vue chez sa source depuis N jours est expirée.
JOB_STALE_DAYS = env_int('JOB_STALE_DAYS', 7)
