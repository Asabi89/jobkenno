# Fonctionnalités backend d’eKenno

Le backend Django expose une API REST et sert les espaces web recruteur et administration. PostgreSQL conserve les données. Redis soutient les files de tâches Celery et la couche de canaux utilisée pour le temps réel.

## Architecture

| Composant | Rôle |
|---|---|
| Django 6 et Django REST Framework | Routes, sérialisation, validation, permissions et templates. |
| PostgreSQL et ORM Django | Écritures persistantes, relations et contraintes d’unicité. Les migrations versionnent le schéma. |
| Celery, Redis et Channels | Tâches asynchrones et canal d’événements utilisateur sur `/ws/v1/events/`. |
| Docker Compose et OpenAPI | Exécution locale des services et documentation du contrat API. Swagger est disponible en local. |

**Client web ou mobile → vue API → sérialiseur et permissions → service métier → PostgreSQL**

## Fonctions et points d’entrée

| Fonction | Entrée | Traitement serveur |
|---|---|---|
| Authentifier un candidat | `/api/v1/auth/` | Inscription, connexion, jetons JWT, renouvellement et vérification e-mail. |
| Gérer le profil | `/api/v1/me/profile/`, `/api/v1/me/experiences/`, `/api/v1/me/preferences/` | Contrôle du propriétaire, validation des données et persistance. |
| Chercher une offre | `/api/v1/jobs/` et `/api/v1/catalog/` | Filtrage, détail, référentiels et critères de correspondance. Une offre en brouillon reste privée. |
| Importer un CV | `POST /api/v1/me/cvs/` | Upload multipart, vérification du fichier, proposition d’extraction et accès via lien signé. DeepSeek dépend de la configuration. |
| Déposer et suivre une candidature | `/api/v1/applications/`, `/api/v1/interviews/`, `/api/v1/conversations/` | Brouillon, réponses requises, contrôle du doublon actif, dépôt, suivi et échanges. |
| Gérer le recrutement | `/recruteur/` et `/console/` | Interfaces Django. La session, les rôles et l’appartenance à l’entreprise déterminent l’accès. |

## Vérification et limites

Les dix cas du MVP ont vérifié le catalogue public, l’isolation des données, le CRUD expérience et le dépôt d’une candidature sur PostgreSQL. Les tests de régression couvrent aussi la validation de réponses, certains droits recruteur et le contrôle de fichiers. Le paiement et la facturation ne disposent pas de traitement serveur.

Voir le [modèle de données](MODELE_DONNEES.md), les [résultats](TESTS.md) et les [commandes de lancement](LANCEMENT.md).
