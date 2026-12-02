# Déploiement d’eKenno

## Accès en production

| Espace | Accès |
|---|---|
| Application candidat | [ekenno.com](https://ekenno.com/) |
| Espace recruteur | [Accueil](https://hire.ekenno.com/recruteur/home/) · [Connexion](https://hire.ekenno.com/recruteur/connexion/) |
| Console administrateur | [Connexion](https://da.ekenno.com/console/connexion/) |
| Django Admin | [Connexion superutilisateur](https://da.ekenno.com/amios/login/) |
| Backend | [Santé de l’API](https://back.ekenno.com/api/v1/health/) |

La documentation interactive Swagger et Redoc est disponible en développement. Le proxy de production restreint les routes de documentation et de schéma sur le domaine de l’API.

## Architecture d’hébergement

- **Cloudflare** gère le DNS des domaines publics. Le trafic HTTPS arrive sur le proxy Nginx du VPS.
- **Nginx** sert l’export web Expo sur `ekenno.com` et dirige les requêtes vers Django selon le domaine. `hire.ekenno.com` dessert l’espace recruteur et `da.ekenno.com` la console et Django Admin. `back.ekenno.com` reçoit les appels REST sous `/api/v1/` et les événements WebSocket sous `/ws/v1/events/`.
- **Docker Compose** exécute Django via Uvicorn, PostgreSQL, Redis, les workers Celery et Celery Beat. Redis sert au cache, à la file Celery et à la diffusion des événements via Channels. WhiteNoise sert les ressources statiques Django préparées par `collectstatic`.
- **Le client candidat** utilise l’origine HTTPS de l’API pour les requêtes et les événements. L’export web est publié sur le VPS. Les builds distribués via EAS suivent la procédure de [l’application mobile](../mobile/README.md).

## Préparation et mise en production

1. Identifier la révision Git à livrer et sauvegarder la base et les fichiers persistants avant la mise à jour. Construire l’image backend à partir de [son Dockerfile](../backend_v2/Dockerfile) et préparer les fichiers Compose [de base](../backend_v2/docker-compose.yml) et [de production](../backend_v2/docker-compose.prod.yml).
2. Sur le VPS, injecter les paramètres de l’environnement de production via le mécanisme de secrets de l’hôte. Lancer Django avec `DJANGO_SETTINGS_MODULE=config.settings.prod`. Définir les hôtes autorisés, les origines CORS et CSRF, les URLs publiques, les accès PostgreSQL et Redis et les paramètres des intégrations. Le [fichier d’exemple](../backend_v2/.env.example) décrit le format.
3. Exécuter `python manage.py check --deploy`, appliquer les migrations examinées et lancer `python manage.py collectstatic --noinput` avant la mise en service. Démarrer l’API, les workers et le planificateur Celery avec la configuration de production.
4. Dans `mobile/`, installer les dépendances avec `npm ci`. Définir `EXPO_PUBLIC_API_URL=https://back.ekenno.com` et `EXPO_PUBLIC_SITE_URL=https://ekenno.com` dans l’environnement de compilation. Exécuter `npx expo export --platform web` et publier le répertoire généré derrière Nginx. Appliquer le routage SPA aux routes gérées par Expo.
5. Contrôler la configuration Nginx avec `nginx -t`, puis vérifier les URLs ci-dessus, le HTTPS et les parcours candidat, recruteur et administrateur. Contrôler l’état des conteneurs et la consommation des files Celery. En cas d’échec, redéployer l’image et l’export précédents après vérification de leur compatibilité avec les migrations appliquées.

La configuration Django de production désactive `DEBUG` et active les options de sécurité HTTPS. Les paramètres opérationnels et les secrets sont conservés sur l’hôte.
