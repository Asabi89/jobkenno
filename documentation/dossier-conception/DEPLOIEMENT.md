# Déploiement en production

eKenno est hébergé sur un VPS. L’application web candidat est publiée sous forme d’export Expo et appelle l’API Django en HTTPS. Les espaces recruteur et administrateur utilisent des pages rendues par Django, sur des sous-domaines dédiés.

| Espace | Accès |
|---|---|
| Application candidat | [ekenno.com](https://ekenno.com/) |
| Espace recruteur | [Accueil](https://hire.ekenno.com/recruteur/home/) · [Connexion](https://hire.ekenno.com/recruteur/connexion/) |
| Console administrateur | [Connexion](https://da.ekenno.com/console/connexion/) |
| Django Admin | [Connexion superutilisateur](https://da.ekenno.com/amios/login/) |
| Backend | [Santé de l’API](https://back.ekenno.com/api/v1/health/) |

## Organisation

```text
Navigateurs et application candidat
                │ HTTPS
                ▼
          Cloudflare et Nginx
                ├── ekenno.com      → export web Expo
                ├── hire.ekenno.com → pages Django recruteur
                ├── da.ekenno.com   → console et Django Admin
                └── back.ekenno.com → API REST et WebSocket
                                           │
                               Django / Uvicorn (Docker)
                                   ├── PostgreSQL
                                   └── Redis / Celery / Beat
```

- **Le frontend candidat** affiche les offres et le suivi via les données de l’API.
- **Le backend** applique les règles métier, les droits d’accès et la validation. PostgreSQL conserve les données. Redis et Celery prennent en charge le traitement asynchrone, notamment les envois d’e-mails.
- **Le proxy** sépare les accès par domaine. La console requiert un compte administrateur et Django Admin un compte superutilisateur. Les accès de démonstration sont transmis séparément.

Une livraison associe une révision Git à une image Django et à un export Expo. Après publication, la recette vérifie l’accès aux espaces, l’appel à l’API et un parcours métier par rôle.

Les commandes et contrôles de mise en service figurent dans le [guide de déploiement technique](../../docs/DEPLOYMENT.md). Pour une démonstration avec des données d’essai, utiliser le [guide de lancement local](LANCEMENT.md).
