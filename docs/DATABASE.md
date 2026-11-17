# Data Model

**Engine:** PostgreSQL (`django.db.backends.postgresql`, `psycopg` 3), with
`django.contrib.postgres` features. **Auth user model:** `accounts.User`.
Schema is defined by Django models across the apps below; the **authoritative
source is the migrations** (`backend_v2/kenno/*/migrations/`, 87 migration files).

> This document is a verified high-level map derived from the app layout and the
> schema enums declared in `config/settings/base.py`. For exact fields, read the
> models/migrations; update this file when the schema changes.

## Domains and key entities

| App | Key entities (observed) | Notable enums |
|---|---|---|
| `accounts` | `User`, MFA fields (email OTP), OAuth links | `User.Role` |
| `companies` | `Company`, `Membership`, `CompanyRelation` | `Membership.Role` |
| `catalog` | reference data: occupations, cities, skills | `EducationLevel`, `WorkMode`, `ContractType` |
| `jobs` | `Job`, `JobReport`, provider records | `Job.Status`, `Job.ApplyMethod`, `Job.Visibility`, `JobReport.Reason` |
| `candidates` | `Profile`, `CV`, `CVExtraction`, `CVShareLink`, `Letter`, `LetterTemplate` | `CVExtraction.Status` |
| `applications` | `Application`, `Interview` | `Application.Status`, `Interview.Mode` |
| `matching` | match results, job alerts | — |
| `notifications` | `Notification` | `Notification.Type` |
| `messaging` | conversations / messages | — |
| `support` | `LegalDocument`, `SupportTicket` | `LegalDocument.Slug`, `SupportTicket.Topic` |
| `integrations` | connected mail accounts | — |
| `core` | `StoredFile`, outbox, audit, shared base models | — |

## Relationships (high level)
- A `User` (role candidate/recruiter/admin) owns a candidate `Profile` or belongs to a `Company` via `Membership`.
- `Job` belongs optionally to a `Company` (or carries an external company name) and to a provider; candidates create `Application`s against jobs, which progress through `Application.Status` and may have `Interview`s.
- `CV` belongs to a `Profile`; `CVExtraction` derives structured data from a `CV`; `CVShareLink` exposes a CV via a revocable, expiring token.
- `StoredFile` (in `core`) backs all uploads; files are served only via signed URLs.

## Conventions
- `DEFAULT_AUTO_FIELD = BigAutoField`.
- Timestamps in UTC (`USE_TZ = True`); display timezone `Europe/Paris`.
- Migrations are reviewed and reversible where feasible; never run destructive migrations against production data (see [DEPLOYMENT.md](DEPLOYMENT.md)).
