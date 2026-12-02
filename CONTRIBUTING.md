# Contributing to Kenno

This project is developed by **two collaborators** working in parallel. This guide describes how we work so the history stays clean, traceable, and reviewable.

## Golden rules

- Never commit secrets. Configuration comes from `.env` files (git-ignored).
- Never fabricate work: no fake commits, no fake PRs, no invented history, no author impersonation.
- Preserve working features. Audit before replacing; don't rewrite functioning code for aesthetics.
- Don't claim something works (a test, a feature) unless you verified it.
- Small, reversible, reviewable changes over large rewrites.

## Workflow

1. Pick (or open) an issue. One issue = one unit of work.
2. Branch off `develop` using the naming in [docs/BRANCHING_STRATEGY.md](docs/BRANCHING_STRATEGY.md).
3. Make the change; add/adapt tests; run the checks below.
4. Commit using Conventional Commits (below).
5. Open a Pull Request into `develop`, fill the PR template, link the issue.
6. The other developer reviews. Merge after approval + green CI.

`main` is always releasable. `develop` is the integration branch. See the branching doc for the full model.

## Conventional Commits

```
<type>(<scope>): <short imperative summary>
```

Types: `feat`, `fix`, `refactor`, `docs`, `test`, `chore`, `perf`, `ci`.
Scopes are component/domain, e.g. `backend`, `mobile`, `frontend`, `auth`, `jobs`, `ci`.

Examples:
```
feat(auth): add email OTP verification on recruiter login
fix(jobs): handle empty salary range in search filters
docs(readme): document mobile quickstart
test(candidates): cover CV extraction confirmation flow
```

## Local checks before a PR

| Component | Commands |
|---|---|
| Backend | `cd backend_v2 && pytest` |
| Mobile | `cd mobile && npm run check`  (typecheck + lint + test) |
| Frontend | Manual: open the changed page(s); check the browser console |

Don't mark a task done until its acceptance criteria in the issue are met and the relevant checks pass. See [docs/TESTING_STRATEGY.md](docs/TESTING_STRATEGY.md).

## Code style

Follow [docs/CODING_STANDARDS.md](docs/CODING_STANDARDS.md) and the conventions already in the code you touch. Backend follows Django/DRF conventions; mobile uses the existing component/feature structure and NativeWind. Run formatters (`npm run format` for mobile) before committing.

## Ownership

Review responsibilities are encoded in [`.github/CODEOWNERS`](.github/CODEOWNERS) and described in [docs/TEAM_ROLES.md](docs/TEAM_ROLES.md). Changes to shared contracts (API schema, auth, design system) require review from both developers.
