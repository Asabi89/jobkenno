# Changelog

All notable changes to this project are documented here. Format based on
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versioning will follow
[Semantic Versioning](https://semver.org/) once the first release is tagged.

## [Unreleased]

### Added
- Monorepo structure: `backend_v2`, `mobile`, `frontend`, `motion-design`, `docs` brought under version control.
- Collaborative scaffolding: `CONTRIBUTING.md`, process docs under `docs/`, `.github/` templates, CI workflow.
- Code audit report under `docs/audit/`.

### Changed
- Hardened `.gitignore` to exclude provider secrets (`enviro/`, `*.pem`, `*.key`) and `backend_v2/enviro/`.
- Absorbed the `mobile/` app into the monorepo (previously a separate, unpushed git repository).

### Security
- Ensured provider credential files are git-ignored (audit SEC-001).

---

_Entries are added under **[Unreleased]** as work merges into `develop`, and moved under a version heading when a release is tagged on `main`._
