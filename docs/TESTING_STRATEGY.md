# Testing Strategy

Goal: catch regressions on critical paths (auth, applications, payments-free
business rules, security controls) without over-testing. Never report a test as
passing unless it actually ran.

## Backend (`backend_v2/`)
- **Framework:** `pytest` + `pytest-django` (`pytest.ini` → `config.settings.test`, `--reuse-db`).
- **Location:** `backend_v2/tests/` (currently 23 `test_*.py`: accounts, applications, candidates, integrations, jobs, recruit_web, …).
- **Run:** `cd backend_v2 && pytest` (needs PostgreSQL; `test` settings use `ALLOWED_HOSTS=['*']`, `DEBUG=False`).
- **Priorities to grow:** authorization/ownership checks, application state transitions, CV extraction confirm flow, signed-file access, throttling.

## Mobile (`mobile/`)
- **Framework:** Jest + `jest-expo` + `@testing-library/react-native` (configured; `passWithNoTests` on).
- **Status:** harness ready, **0 tests written** (debt TEST-001).
- **Run:** `cd mobile && npm test` (or `npm run check` for typecheck + lint + test).
- **First targets:** `shared/api` client (incl. the `apiClient.get` guest-auth contract), `features/offres` job mapping, session handling, a couple of screen smoke tests.

## Frontend (`frontend/`)
- No automated tests (static site). Manual verification: open changed pages, check the browser console for errors, verify against mockups.

## Definition of done (testing)
- New/changed behavior has a test, or a documented reason it can't be tested.
- Relevant suite is green locally and in CI.
- Baseline failures are recorded separately from new failures.
- Security-relevant changes include a regression test (authz, validation, file access).

## CI
`.github/workflows/ci.yml` runs backend `pytest` (with a Postgres service) and mobile `typecheck`/`lint`/`test` on pushes and PRs to `main`/`develop`.
