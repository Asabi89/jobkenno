# jobkenno (eKenno)

**eKenno (Kenno)** — plateforme intelligente de recrutement. Les candidats utilisent une application universelle mobile & web (Expo / React Native) ; les recruteurs et administrateurs utilisent des consoles web servies par le backend Django.

Ce dépôt est un **monorepo** regroupant le backend, l’application candidat et la documentation du projet.

## En production

| Espace | Accès |
|---|---|
| Application candidat | [ekenno.com](https://ekenno.com/) |
| Espace recruteur | [Accueil](https://hire.ekenno.com/recruteur/home/) · [Connexion](https://hire.ekenno.com/recruteur/connexion/) |
| Console administrateur | [Connexion](https://da.ekenno.com/console/connexion/) |
| Django Admin | [Connexion superutilisateur](https://da.ekenno.com/amios/login/) |
| Backend | [Santé de l’API](https://back.ekenno.com/api/v1/health/) |

Le [Guide de déploiement](docs/DEPLOYMENT.md) décrit l’hébergement, le routage des domaines et les contrôles de mise en service.

## Architecture du dépôt

| Dossier | Composant | Stack |
|---|---|---|
| [`backend_v2/`](backend_v2/) | API REST (`/api/v1`), WebSockets, workers Celery, consoles Recruteur (`/recruteur/`), Admin (`/console/`) et Django Admin (`/amios/`) | Django 6, DRF 3.17, SimpleJWT, Celery, Channels, PostgreSQL 18, Redis 8 |
| [`mobile/`](mobile/) | Application Candidat (Android, iOS, Web SPA) | Expo SDK 58, React Native 0.88, React 19, TypeScript, Expo Router, NativeWind, TanStack Query |
| [`docs/`](docs/) | Documentation technique (architecture backend, API, base de données, déploiement, tests) | Markdown |
| [`documentation/dossier-conception/`](documentation/dossier-conception/) | Dossier de conception complet du projet | Markdown / JSON |
| [`documentation/presentation-pdf/`](documentation/presentation-pdf/) | Cahiers techniques et présentation globale (PDF) | PDF |

> Les secrets ne sont jamais commités. Copiez [`backend_v2/.env.example`](backend_v2/.env.example) vers `backend_v2/.env` en local.

---

## Démarrage rapide

### 1. Backend avec Docker *(recommandé)*

Prérequis : Docker Desktop démarré (conteneurs Linux) et Docker Compose.

```bash
cd backend_v2
cp .env.example .env          # renseignez des valeurs locales (garder .env privé)
docker compose up -d --build
```

Par défaut, Docker démarre une **pile légère de 5 conteneurs** : `postgres`, `redis`, `api` (port `8001`), `worker-default` (files `default,mail,sync,ai`) et `beat`.  
Pour lancer les 4 workers isolés + Flower (`:5555`) :

```bash
docker compose --profile full up -d --build
```

**Alimenter les référentiels (onboarding ROME 4.0, compétences, villes) :**
```bash
docker compose exec api python manage.py import_rome
docker compose exec api python manage.py import_skills_extra
docker compose exec api python manage.py import_cities
```

**Créer un compte superutilisateur :**
```bash
docker compose exec api python manage.py createsuperuser
```

**URLs locales (Docker) :**

| Espace | URL |
|---|---|
| Santé API | http://localhost:8001/api/v1/health/ |
| Documentation Swagger / Redoc | http://localhost:8001/api/v1/docs/ · http://localhost:8001/api/v1/redoc/ |
| Vitrine Entreprises | http://localhost:8001/entreprises/ |
| Espace Entreprise / Recruteur (ATS) | http://localhost:8001/recruteur/connexion/ |
| Console Admin Kenno + Analytique | http://localhost:8001/console/connexion/ · `/console/analytique/` |
| Django Admin (superuser) | http://localhost:8001/amios/ |
| Flower *(profil `full` uniquement)* | http://localhost:5555 |

Ports exposés localement : **API `8001`**, **PostgreSQL `5433`**, **Redis `6380`**, **Flower `5555`**.

---

### 2. Backend en local (sans Docker)

Prérequis : Python 3.13, PostgreSQL, Redis (facultatif en dev : bascule automatique en cache mémoire si Redis est arrêté).

```bash
cd backend_v2
python -m venv .venv
# Windows : .venv\Scripts\activate   |   macOS/Linux : source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver            # http://localhost:8000 (config.settings.dev)
```

Pour les tâches asynchrones en local :
```bash
celery -A config worker -Q default,mail,sync,ai -l info
```

---

### 3. Application Candidat (`mobile/`)

Prérequis : Node.js 20+.

Définissez `EXPO_PUBLIC_API_URL` sans suffixe `/api/v1` (`http://localhost:8001` sur navigateur PC, ou `http://IP_DU_PC:8001` sur téléphone physique).

```bash
cd mobile
npm install
npx expo start -c     # a = Android, i = iOS, w = Web
```

Scripts utiles :
- `npm run typecheck` (`tsc --noEmit`)
- `npm run lint` (`expo lint`)
- `npm test` (Jest)
- `npm run check` (`typecheck` + `lint` + `test`)
- `npm run api:schema && npm run api:types` (regénère `mobile/openapi.json` et `mobile/src/shared/api/schema.ts` depuis `backend_v2`)

---

## Tests & qualité

| Composant | Commande | Notes |
|---|---|---|
| Backend (Docker) | `cd backend_v2 && docker compose run --rm api pytest` | `config.settings.test` (PostgreSQL requis) |
| Backend (checks) | `cd backend_v2 && docker compose run --rm api python manage.py check && docker compose run --rm api python manage.py makemigrations --check --dry-run` | Vérification Django & migrations |
| Mobile | `cd mobile && npm run check` | TypeScript + ESLint + Jest |

---

## Documentation & contribution

- **Documentation technique :** [`docs/ARCHITECTURE_BACKEND_V2.md`](docs/ARCHITECTURE_BACKEND_V2.md) · [`docs/API.md`](docs/API.md) · [`docs/DATABASE.md`](docs/DATABASE.md) · [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) · [`docs/TESTING_STRATEGY.md`](docs/TESTING_STRATEGY.md)
- **Application mobile :** [`mobile/README.md`](mobile/README.md) · [`mobile/AGENTS.md`](mobile/AGENTS.md) · [`mobile/MIGRATION.md`](mobile/MIGRATION.md)
- **Dossier de conception & PDF :** [`documentation/dossier-conception/`](documentation/dossier-conception/) · [`documentation/presentation-pdf/`](documentation/presentation-pdf/)
- **Contribution & règles :** [`CONTRIBUTING.md`](CONTRIBUTING.md) · [`AGENTS.md`](AGENTS.md) · [`CHANGELOG.md`](CHANGELOG.md)
