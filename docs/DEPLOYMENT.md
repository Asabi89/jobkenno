# Deployment

> This describes the intended deployment shape from the code and config present
> in the repo. Operational scripts (`deploy.py`, `setup_nginx.py`, `run_certbot.py`,
> etc.) currently live in the **parent `kenn` workspace**, outside this repository;
> treat the steps below as the contract, and keep infra scripts/secrets out of git.

## Runtime shape
- **App:** Django (ASGI via `uvicorn`), served behind a reverse proxy (nginx) with TLS (certbot).
- **Static:** served by WhiteNoise (`collectstatic` → `STATIC_ROOT`).
- **Data:** PostgreSQL.
- **Redis:** cache, Celery broker, and Channels layer.
- **Workers:** Celery worker(s) + Celery Beat (scheduled tasks).
- **Containers:** `backend_v2/docker-compose.yml` is the starting point.

## Production settings (`config.settings.prod`)
Confirmed hardening: `DEBUG=False`, `ALLOWED_HOSTS` from env, `SECURE_SSL_REDIRECT`,
`SECURE_PROXY_SSL_HEADER`, HSTS (1 year, subdomains, preload), `SECURE_CONTENT_TYPE_NOSNIFF`,
`X_FRAME_OPTIONS=DENY`. Boot with `DJANGO_SETTINGS_MODULE=config.settings.prod`
(audit SEC-003: verify this is actually set in the deploy environment).

## Required environment
Set via the host's secret manager / `.env` (never committed): `DJANGO_SECRET_KEY`,
`DJANGO_ALLOWED_HOSTS`, `POSTGRES_*`, `REDIS_URL`, `FIELD_ENCRYPTION_KEY`,
`EMAIL_*`, `FRONTEND_URL`, `API_PUBLIC_URL`, OAuth client IDs/secrets,
`DEEPSEEK_API_KEY`, job-provider keys, `FLOWER_BASIC_AUTH`, `EXPO_ACCESS_TOKEN`.

## Release steps (outline)
1. Merge `develop → main` via PR; tag `vX.Y.Z`.
2. Build/pull images; run `python manage.py migrate` (reviewed, reversible migrations — **never destructive against prod data**).
3. `collectstatic`; restart app + workers + beat.
4. Smoke-test health endpoints and a core user journey.
5. Monitor logs/Flower.

## Mobile
Built and shipped with EAS (`eas build` / `eas submit` / `eas update`) per `mobile/AGENTS.md`; not part of the server deploy.

## Safety
Any destructive operation (data migration, deletion, infra change) requires explicit approval and a backup/rollback plan. See [DECISIONS/](DECISIONS/) for recorded infra choices.
