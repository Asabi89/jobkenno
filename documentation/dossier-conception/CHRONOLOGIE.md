# Chronologie et preuves des vérifications

## Historique Git

| Référence | Ce qu’elle atteste |
|---|---|
| GitHub · `main` et `david_back` | Le dernier commit publié sur les deux branches est `f6ddf5a`. Git indique le **17 novembre 2026**. |
| Référence locale · `8db653d` | L’import daté du **18 novembre 2026** contient déjà Django, Expo, le prototype statique et six suites backend. L’arbre de ce commit établit la présence des fichiers à ce repère. |

## Vérifications consignées hors historique publié

| Vérification | Preuve |
|---|---|
| 23 novembre 2026 | Le rapport local `docs/audit/FRONTEND_ROLE_AUDIT_2026-11-23.md` consigne des parcours testés sur PostgreSQL avec des comptes fictifs. Le snapshot exact reste à confirmer. |
| Import CV et partage | Les vérifications couvrent un import PDF via DeepSeek et un contrôle du lien partagé dans Chrome. |
| Validation du dossier final | les dix cas FR01–FR10 ont été écrits et exécutés sur PostgreSQL jetable. La revue adverse a entraîné dix régressions supplémentaires. [Résultats](TESTS.md) |

Les dates Git identifient les versions consultées. Les résultats d’exécution sont consignés dans [TESTS.md](TESTS.md).
