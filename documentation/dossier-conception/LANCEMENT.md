# Lancement local

Les adresses publiques et l’architecture d’hébergement figurent dans [Déploiement en production](DEPLOIEMENT.md).

Préparer Git, Docker Desktop avec le moteur Linux, Node.js et npm. Utiliser la branche `main` du dépôt qui contient `backend_v2/` et `mobile/`.

Depuis la racine sous PowerShell, démarrer le backend :

```powershell
Set-Location backend_v2
if (!(Test-Path .env)) { Copy-Item .env.example .env }
docker compose up -d --build
Invoke-RestMethod http://localhost:8001/api/v1/health/
```

Ouvrir un autre terminal à la racine de la même copie :

```powershell
Set-Location mobile
npm ci
$env:EXPO_NO_DOTENV = '1'
$env:EXPO_PUBLIC_API_URL = 'http://localhost:8001'
npx expo start --web
```

Utiliser l’adresse affichée par Expo. Swagger local est à `http://localhost:8001/api/v1/docs/`. Importer les catalogues si le parcours d’onboarding en a besoin :

```powershell
docker compose exec api python manage.py import_rome
docker compose exec api python manage.py import_skills_extra
docker compose exec api python manage.py import_cities
```

Pour la démo, préparer dans la **base locale** un candidat vérifié et une offre interne publiée liée à une entreprise vérifiée. Le mode de développement peut afficher les codes e-mail dans les logs. Utiliser des identités et des documents de test. Lancer `docker compose down` depuis `backend_v2/` pour arrêter la pile en conservant ses données.

Le moteur Docker local ne répondait pas lors du contrôle de ce dossier. Le lancement complet depuis une machine vierge et le parcours Expo dans le navigateur restent à vérifier par le binôme.
