# Kenno — Agent Developer Guide

This is the tool-agnostic entry point for AI coding agents working in the **Kenno** monorepo. Read this file and [`docs/PROJECT_STATE.md`](docs/PROJECT_STATE.md) before modifying code.

## 1. Repository Map

| Path | Component | Stack | Owner |
|---|---|---|---|
| `backend_v2/` | REST API (`/api/v1`), WebSockets, Celery workers, Recruiter (`/recruit/`) & Admin (`/console/`) Django templates | Django 6, DRF 3.17, SimpleJWT, Celery, Channels, PostgreSQL, Redis | David (`@Asabi89`) |
| `mobile/` | Candidate mobile app | Expo SDK 58, React Native 0.88, React 19, TypeScript, Expo Router, NativeWind, TanStack Query | Daniel (`@aaimeraud`) |
| `frontend/` | Public & company static site | Vanilla HTML / CSS / JS (no build step) | Daniel (`@aaimeraud`) |
| `docs/` | Architecture, audit, backlog, ADRs, project state | Markdown | Both |

### Additional Agent Instructions
- **State & active phase:** [`docs/PROJECT_STATE.md`](docs/PROJECT_STATE.md) (always check first; overrides Phase-0 lock in `CLAUDE.md` when a later phase/task is approved).
- **Detailed engineering rules & stop conditions:** [`CLAUDE.md`](CLAUDE.md).
- **Mobile / Expo rules:** [`mobile/AGENTS.md`](mobile/AGENTS.md) — **mandatory** before touching `mobile/` (always check `package.json` version and Expo SDK 58 docs; always use `npx expo install`).
- **Coding standards & branching:** [`docs/CODING_STANDARDS.md`](docs/CODING_STANDARDS.md), [`docs/BRANCHING_STRATEGY.md`](docs/BRANCHING_STRATEGY.md), [`CONTRIBUTING.md`](CONTRIBUTING.md).

## 2. Hard Safeguards (Never Violate)

1. **Secrets & credentials:** NEVER read, print, log, or commit `.env`, `.env.*` (except `.env.example`), `backend_v2/enviro/`, `*.pem`, or `*.key`. Use `backend_v2/.env.example` as the schema reference.
2. **Git safety:**
   - NEVER commit directly to `main` or `develop` without explicit user instruction; use short-lived branches off `develop` (`feature/`, `fix/`, `refactor/`, `docs/`, `chore/`).
   - NEVER run `git push --force`, `git reset --hard`, or rewrite published history.
   - Use Conventional Commits (`feat(scope): ...`, `fix(scope): ...`).
3. **Database & destructive ops:** NEVER run `manage.py flush`, `sqlflush`, `DROP TABLE`, or destructive migrations without explicit user approval and a reversible plan.
4. **No fake completion:** NEVER claim a test, build, or endpoint works unless you actually executed it and observed it pass. Never replace backend failures with mock/fallback success data.
5. **Preserve working code:** Inspect before replacing; make minimal, focused, reviewable diffs. Do not refactor unrelated modules.
6. **API contract discipline:** If you change any backend endpoint/serializer, regenerate `mobile/openapi.json` and `mobile/src/shared/api/schema.ts` and note the contract change.

## 3. Verification Commands

Run the relevant checks before declaring any task done:

### Backend (`backend_v2/`)
```bash
cd backend_v2
ruff check .
python manage.py check
python manage.py makemigrations --check --dry-run
pytest
```

### Mobile (`mobile/`)
```bash
cd mobile
npm run typecheck      # tsc --noEmit
npm run lint           # expo lint (enforces anti-mock guardrail)
npm test               # jest
npm run format         # prettier --write "src/**/*.{ts,tsx}"
```

### OpenAPI → Mobile Types Sync
```bash
cd mobile
npm run api:schema     # regenerates mobile/openapi.json from backend_v2
npm run api:types      # regenerates mobile/src/shared/api/schema.ts
```

## 4. Definition of Done

Before finishing any task:
1. Relevant automated checks pass (report exact commands and outputs; if a check could not run, state why explicitly).
2. No secrets, debug dumps, or raw `console.*` introduced.
3. Update [`docs/PROJECT_STATE.md`](docs/PROJECT_STATE.md) and [`docs/BACKLOG.md`](docs/BACKLOG.md) when completing a tracked item.
