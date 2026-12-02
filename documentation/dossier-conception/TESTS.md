# Dix cas de vérification du MVP

Ces dix cas vérifient le parcours de démonstration. La suite utilise des données fictives et contrôle les réponses de l’API ainsi que les changements enregistrés dans PostgreSQL. Elle couvre les accès publics et les opérations réservées aux candidats connectés.

| Cas | Précondition et action | Attendu vérifié | Observation |
|---|---|---|---|
| FR01 | Visiteur, offre interne publiée. Ouvrir la fiche. | HTTP 200 et titre exact. | Réussi |
| FR02 | Visiteur, même offre repassée en brouillon. Ouvrir la fiche. | HTTP 404. | Réussi |
| FR03 | Visiteur sans jeton. Lire le profil privé. | HTTP 401. | Réussi |
| FR04 | Candidat, expérience avec dates valides. Créer et relire. | HTTP 201 puis 200. Ligne liée au candidat. | Réussi |
| FR05 | Candidat propriétaire. Modifier le titre de son expérience. | HTTP 200. Le nouveau titre est relu en API et en base. | Réussi |
| FR06 | Candidat, date de fin avant le début. Créer une expérience. | HTTP 400 dans le champ `end`. Aucune ligne invalide. | Réussi |
| FR07 | Candidat propriétaire. Supprimer l’expérience. | HTTP 204, relecture 404, ligne absente en base. | Réussi |
| FR08 | Second candidat. Lire puis modifier l’expérience d’autrui. | HTTP 404 aux deux requêtes. Titre inchangé. | Réussi |
| FR09 | Candidat, offre interne, CV et réponse obligatoire. Déposer son dossier. | HTTP 201, statut `sent`, ligne en base et entrée dans le suivi. | Réussi |
| FR10 | Candidature active. Retenter l’envoi puis consulter depuis un autre compte. | Doublon refusé, une seule ligne et accès tiers HTTP 404. | Réussi |

## Exécution observée

- Premier passage · **10/10 réussis** en 35,38 s.
- Second passage avec les corrections backend locales montées dans l’image · **20/20 réussis** en 45,99 s. Il comprend les dix cas du MVP et dix cas de régression portant sur les droits recruteur, le type des réponses, la détection des fichiers et la commande de démonstration.
- Suite existante sur la même configuration corrigée · **29/29 réussis** en 68,73 s pour `test_candidates.py`, `test_applications.py` et `test_recruit_web.py`.
- Environnement · Django 6.0.5, pytest 9.1.1 et PostgreSQL dans une pile Docker isolée de la production.
- Expo · `npm run typecheck` et ESLint ciblé passent. Le parcours de bout en bout avec le nouveau bundle Expo n’a pas été joué au navigateur.

Rejouer les tests depuis `backend_v2/` avec un backend Docker construit et une base locale de développement :

```powershell
docker compose run --rm api pytest -vv -o addopts= tests/test_fil_rouge.py tests/test_fil_rouge_corrections.py
```

Le dossier de remise contient aussi [les dix cas d’évaluation de prompt](evaluation-prompt.json). Ils mesurent un autre objet que le comportement API.
