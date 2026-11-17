# Backend Kenno v2 — architecture de la réécriture complète

**Décision du 27/10/2026 :** le backend est **entièrement réécrit**. L'ancien code est archivé dans `kenno/backend_legacy/` comme référence (modèles d'e-mails, PDF, scénarios de test) et n'est plus exécuté. Le nouveau projet vit dans `kenno/backend/`, sur PostgreSQL, avec une base neuve.

**Sources de vérité :**
- `INVENTAIRE_FONCTIONNALITES.md` : chaque ligne de l'annexe A doit être servie par ce backend ;
- les specs `BACKEND_CANDIDAT.md`, `BACKEND_RECRUTEUR.md` et `BACKEND_ADMIN.md` ;
- les décisions de `PLAN_IMPLEMENTATION_REELLE.md`.

---

## 1. Règles techniques (non négociables)

1. **Logique dans les services, vues fines.** Chaque domaine a :
   - `models.py` : données et contraintes ;
   - `services.py` : règles métier, transactions, évènements ;
   - `selectors.py` : lectures et requêtes ;
   - `api/` : sérialiseurs et vues.

   Une vue ne contient pas de règle métier.
2. **Contrats stricts.** Tout sérialiseur d'écriture **refuse les champs inconnus** (400 avec la liste des champs), ce qui interdit les pertes silencieuses. Les noms de champs sont uniques et identiques entre l'app et le serveur.
3. **Format d'erreur unique :**
   - corps : `{ "code": "...", "detail": "...", "fields": { champ: [messages] } }` ;
   - codes HTTP : 400 / 401 / 403 / 404 / 409 / 410 / 422 / 429, jamais de 500 attendu.
4. **Permissions partout, côté serveur :**
   - rôle de compte (candidat, recruteur, admin) ;
   - rôle dans l'entreprise (owner, admin, recruiter, hiring_manager, interviewer, viewer) ;
   - permissions admin (matrice des 8 permissions).

   Un objet n'est jamais lu hors de son périmètre.
5. **Aucune donnée inventée.** Une valeur absente vaut `null` ou une liste vide. Pas de note, de score ou de ville par défaut. Les données de démonstration n'existent pas en base.
6. **Évènements métier.** Chaque fait (candidature, étape, entretien, offre, message, décision admin…) passe par `events` :
   - timeline ;
   - notifications in-app et push ;
   - e-mails (en tâche de fond, après commit) ;
   - audit.

   Les envois respectent les préférences de notification de l'utilisateur.
7. **Tâches en arrière-plan avec Celery** (courtier Redis) :
   - **Workers séparés par file**, chacun dans son conteneur : `mail` (e-mails, push), `sync` (18 fournisseurs d'offres), `ai` (DeepSeek, extraction de CV), `default` (alertes, exports RGPD, analytics).
   - **Celery Beat** pour les tâches planifiées (synchros, expiration, alertes, rappels J-1, agrégats quotidiens).
   - **Flower** pour suivre les workers et les tâches en échec.
   - Les tâches sont enfilées **après commit**, avec retries à délai croissant, limite de temps et file des échecs visible dans la console admin (santé).
8. **Fichiers privés.** Stockage hors du dossier public ; accès par **URL signée expirante**. Types autorisés par liste blanche (MIME vérifié sur le contenu), taille maximale par usage, empreinte SHA-256.
9. **IA (DeepSeek) :**
   - un seul client et des prompts versionnés ;
   - sortie JSON validée par un schéma ;
   - journal de chaque appel : fonction, durée, jetons, statut ;
   - quota par utilisateur.

   Toute sortie est une **proposition** que l'utilisateur relit. Sans clé, la fonction renvoie « indisponible », sans aucune fausse sortie.
10. **OpenAPI généré** (drf-spectacular) et **servi tel quel** : plus de fichier statique. Les types TypeScript du mobile sont générés depuis ce schéma.
11. **Tests sur PostgreSQL** pour chaque domaine (pytest-django) + scénarios de bout en bout par rôle. Un domaine n'est pas « fini » sans ses tests.
12. **Sécurité :**
    - jetons JWT courts + refresh avec rotation et liste noire ;
    - limitation de débit sur l'authentification, l'IA, le contact et les uploads ;
    - aucun secret dans le code (tout dans `.env`) ;
    - champs sensibles jamais renvoyés.

13. **Une panne isolée ne fait jamais tomber le projet** (décision du 27/10/2026) :
    - **Processus séparés** : l'API, chaque file de workers, Beat, les WebSockets, PostgreSQL et Redis tournent dans des conteneurs distincts, redémarrés automatiquement avec contrôle de santé. Une synchro qui plante n'empêche ni les e-mails, ni l'API.
    - **Effets secondaires découplés** : notifications, e-mails et push sont des tâches Celery enfilées après commit. Leur échec n'annule jamais l'action principale (candidature, message…) et elles sont réessayées.
    - **Appels externes protégés** (fournisseurs d'offres, DeepSeek, OAuth, SMTP, push Expo) : délai maximal, retries et **disjoncteur**. Après N échecs, le service est marqué indisponible pendant un temps et la fonction répond « indisponible » proprement au lieu de bloquer.
    - **Erreurs contenues** : une exception dans un endpoint renvoie une erreur à cette requête seulement ; les récepteurs d'évènements sont isolés les uns des autres.
    - **Santé par composant** : `GET /api/v1/health/` détaille base, Redis, workers et chaque service externe.
14. **Temps réel** : Django Channels (ASGI) + Redis pour les WebSockets. Les nouveaux messages, notifications et changements d'étape sont poussés instantanément dans l'app ; l'app retombe sur un rafraîchissement normal si la connexion temps réel coupe.
15. **Docker** : tout tourne en conteneurs via `docker compose` :
    - `postgres`, `redis` ;
    - `api` (ASGI : HTTP + WebSocket) ;
    - `worker-default`, `worker-mail`, `worker-sync`, `worker-ai` ;
    - `beat`, `flower`.

    Les volumes sont persistants et chaque service a son contrôle de santé.

---

## 2. Domaines et modèles

Tous les modèles héritent de `BaseModel` : `id` UUID, `created_at`, `updated_at`.

### 2.1 `core` (socle)
| Modèle | Rôle |
|---|---|
| `StoredFile` | fichier privé : propriétaire, usage (cv, avatar, attachment, logo, banner, offer_pdf, export…), nom, MIME, taille, sha256 |
| `AuditEntry` | journal immuable : acteur, action, cible, données, IP, date |

### 2.2 `accounts`
| Modèle | Champs clés |
|---|---|
| `User` | email (identifiant), prénom, nom, téléphone, avatar (`StoredFile`), `role` (candidate / recruiter / admin), `status` (active / suspended / deleted), `email_verified_at`, `locale`, `deleted_at` |
| `SocialAccount` | utilisateur, fournisseur (google / apple / linkedin), `subject`, e-mail : connexion OAuth réelle (jeton vérifié côté serveur) |
| `EmailCode` | utilisateur, usage (verify / reset / email_change / delete), code haché, expiration, tentatives, `used_at` |
| `UserSettings` | canaux par type de notification (in-app / push / e-mail), thème, langue, visibilité du profil |
| `DeviceToken` | jeton push Expo par appareil |
| `LegalAcceptance` | document légal + version acceptée + date |

### 2.3 `catalog` (référentiels réels, chargés par migration ou commande d'import, jamais inventés)
| Modèle | Contenu |
|---|---|
| `Skill` + `SkillAlias` | compétences (tech, soft, langue, outil), catégorie, popularité, logo ; synonymes (« React.js » → React) |
| `Occupation` + `OccupationAlias` | métiers (référentiel ROME / ESCO), domaine, synonymes |
| `Domain` | grands domaines de l'onboarding |
| `Objective` | objectifs (alternance, stage, CDI, CDD, freelance, premier emploi…) |
| `City` | communes françaises (code INSEE, codes postaux, département, région, lat / lng) importées de geo.api.gouv.fr ; base du rayon de recherche |

### 2.4 `candidates`
| Modèle | Champs clés |
|---|---|
| `CandidateProfile` | 1–1 utilisateur : titre, résumé, situation, date de naissance, genre, ville (`City`), LinkedIn, site, niveau d'expérience, `onboarding_completed_at`, `completion` (calculée) |
| `Experience` | poste, entreprise, ville, type de contrat, **`start_date` / `end_date` (dates réelles)**, `current`, description, compétences (`Skill`), `hidden`, ordre |
| `Education` | diplôme, niveau (enum), école, domaine, ville, dates, description |
| `CandidateSkill` | compétence (`Skill` ou libellé libre), type, niveau 1–4 (langues : CECRL), source (manuel / CV) |
| `CareerPreferences` | objectifs, métiers visés (`Occupation`), mots-clés, ville + rayon, modes de travail, mobilité, disponibilité + date, contrats, salaire minimum, critères éliminatoires |
| `CV` | type (importé / généré / ciblé), titre, fichier (`StoredFile`), modèle, langue, offre ciblée, principal, texte extrait |
| `CVShareLink` | CV, jeton, expiration, `revoked_at`, nombre de vues : ouvre réellement le CV |
| `CoverLetter` | titre, corps, tags, type (manuelle / modèle / adaptée), offre ciblée, principale, archivée |
| `LetterTemplate` | modèles de lettres servis par l'API |
| `CVExtraction` | fichier, statut (pending / done / failed / confirmed), méthode (ai / heuristic / ocr), texte brut, résultat structuré, confiance par champ, erreur |
| `ConnectedAccount` | outils connectés (Gmail, Outlook, LinkedIn) : jetons chiffrés, portées, dernière synchro |

### 2.5 `companies`
| Modèle | Champs clés |
|---|---|
| `Company` | nom, slug, SIREN, domaine, site, secteur, taille, ville, description, logo, couverture, `status` (pending / verified / suspended / deleted), `verified_at`, page carrière (couleur, titre, intro, bannière, police) |
| `CompanyPhoto` | galerie |
| `Membership` | entreprise, utilisateur, rôle d'équipe, statut |
| `Invitation` | e-mail, rôle, invité par, **jeton haché**, expiration, acceptée / révoquée |
| `RecruiterSettings` | accusé de réception, relances automatiques, gabarits |
| `CompanyReview` | auteur, note 1–5, titre, texte, poste, tags, candidat vérifié, statut (visible / masqué par la modération) |
| `FollowedCompany` / `HiddenCompany` | utilisateur + entreprise inscrite **ou** nom d'entreprise d'une offre importée |
| `TeamActivity` | journal d'équipe |

### 2.6 `jobs`
| Modèle | Champs clés |
|---|---|
| `Job` | entreprise ou nom d'entreprise externe, fournisseur + `external_id` + **`fingerprint`** (dédoublonnage), titre, résumé, description (HTML assaini + texte), missions, profil, avantages, métier (`Occupation`), compétences requises et souhaitées (`JobSkill`), contrat, horaires, mode de travail, **ville (`City`) + lat / lng**, salaire min / max / période / devise, niveau, statut (draft / pending_review / published / paused / closed / expired / rejected), visibilité, mode de candidature (interne / externe + URL), dates de publication / expiration / dernière vue chez la source, **`search_vector`** (plein texte FR) |
| `JobQuestion` | question de candidature (texte / oui-non / choix), obligatoire, ordre |
| `JobReport` | signalement : motif (enum), détail, statut (open / resolved / dismissed), traité par |
| `JobView` → `JobStatDaily` | vues réelles des offres, agrégées par jour (analytics recruteur et admin) |
| `SavedJob` | favori + archivé + note |
| `Provider` / `ProviderBoard` / `SyncRun` | 18 fournisseurs (France, Europe / télétravail, pages carrière d'entreprises), activation, configuration, statut réel de chaque synchro |

### 2.7 `matching` et `search`
| Modèle | Rôle |
|---|---|
| `MatchSignal` | retours du candidat : vue, favori, candidature, « pas intéressé » |
| `SavedSearch` | recherche enregistrée : critères, alerte (immédiate / quotidienne / hebdo), dernière exécution, nouveautés |
| `SearchHistory` | recherches récentes du candidat |

Services :
- moteur de recommandation explicable : filtres stricts → plein texte + trigrammes → score pondéré avec détail → apprentissage des signaux ; option sémantique pgvector ;
- interprétation du langage naturel (DeepSeek + règles) ;
- exécution des alertes.

### 2.8 `applications`
| Modèle | Champs clés |
|---|---|
| `ApplicationDraft` | brouillon par offre : CV, lettre, réponses, pièces jointes, visibilité |
| `Application` | candidat, offre, **copie figée** du CV et de la lettre envoyés, réponses, visibilité du profil, source, `status` (vue candidat), `stage` (pipeline), `furthest_stage`, dates d'envoi / de changement d'étape / d'embauche / de retrait, motif de retrait, dernière relance, note privée du candidat |
| `ApplicationAttachment` | pièces jointes (`StoredFile`) |
| `ApplicationEvent` | timeline : type, libellé, données, auteur, **visibilité** (candidat / recruteur / les deux) |
| `ScorecardTemplate` / `Evaluation` | grille de l'entreprise ; évaluation par membre : notes par critère, recommandation, commentaire |
| `ShortlistEntry` | offre, candidature, rang, état de préparation, note |
| `Interview` | candidature, planifié par, interviewers, début, durée, mode (onsite / video / phone), lieu, lien visio, statut, motif d'annulation, demande de report, rappel envoyé |
| `Offer` / `OfferTemplate` / `OfferApproval` | salaire, contrat, date d'arrivée, date limite, conditions, statut, circuit d'approbation, PDF, réponse du candidat |
| `Hire` / `OnboardingTask` / `HireDocument` | embauche, checklist éditable, documents privés, informations clés, accueil envoyé |
| `TalentProfile` / `TalentNote` | vivier : consentement daté + expiration RGPD, provenance, tags, notes |

### 2.9 `messaging`, `notifications`, `support`, `ai`, `administration`
| Modèle | Champs clés |
|---|---|
| `Conversation` | entreprise, candidat, candidature, offre, dernier message, lectures des deux côtés, archivage et sourdine de chaque côté |
| `Message` | auteur, côté, texte, pièce jointe (`StoredFile`), type (texte / système / invitation entretien) |
| `ConversationReport` | signalement, statut de traitement |
| `Notification` | type, titre, texte, cible (écran + id), `read_at` |
| `FaqArticle` / `LegalDocument` | FAQ éditable ; documents légaux versionnés et publiés |
| `SupportTicket` / `TicketMessage` | demandes de contact, réponses, statut, assignation |
| `AIRequest` | journal des appels IA |
| `AdminRole` / `AdminMembership` | rôles admin et permissions appliquées |
| `PlatformSettings` | maintenance, inscriptions ouvertes, e-mail support… (appliqués par middleware) |
| `PlatformStatDaily` | agrégats plateforme calculés chaque jour (inscriptions, offres, candidatures, sources, entonnoir) |

La facturation est **masquée** (décision du 27/10/2026) : pas de modèle pour l'instant.

---

## 3. API (préfixes)

| Préfixe | Domaine |
|---|---|
| `/api/v1/auth/` | inscription, connexion, refresh, déconnexion, vérification, reset, OAuth, session |
| `/api/v1/me/` | profil, expériences, formation, compétences, préférences, CV, lettres, extraction, réglages, appareils, export RGPD, suppression |
| `/api/v1/catalog/` | compétences, métiers, domaines, objectifs, villes (autocomplétion) |
| `/api/v1/jobs/` | recherche, recommandations, détail, match, signaler, favoris, masquer, recherches enregistrées |
| `/api/v1/companies/` | fiche publique, page carrière, avis, suivre |
| `/api/v1/applications/` | brouillon, envoi, liste, détail, retrait, relance |
| `/api/v1/interviews/` · `/api/v1/offers/` | côté candidat |
| `/api/v1/conversations/` · `/api/v1/notifications/` | messagerie, notifications, badges |
| `/api/v1/support/` | FAQ, légal, tickets |
| `/api/v1/files/<signed>` | téléchargement signé |
| `/api/v1/recruit/` | espace recruteur complet |
| `/api/v1/admin/` | console admin |

---

## 4. Ordre de construction

| Étape | Contenu | Fin d'étape vérifiée par |
|---|---|---|
| 1 | Socle `core` + `accounts` (auth complète, OAuth réel) + `catalog` (imports réels) | tests auth / OAuth / référentiels |
| 2 | `candidates` : profil, CV (import, extraction DeepSeek + relecture, génération PDF, partage), lettres, préférences | tests + extraction mesurée sur de vrais CV |
| 3 | `jobs` + fournisseurs (18) + recherche + matching / recommandations + alertes | tests de pertinence |
| 4 | `applications` + `interviews` + offres + embauches + `messaging` + `notifications` | scénario complet candidat ↔ recruteur |
| 5 | `companies` + espace recruteur complet + vivier + analytics | scénario recruteur |
| 6 | `administration` + `support` + analytics plateforme | scénario admin |
| 7 | App mobile rebranchée écran par écran (candidat, recruteur, admin) jusqu'à cocher toute l'annexe A | vérification dans l'app |
