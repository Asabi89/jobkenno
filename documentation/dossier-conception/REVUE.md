# Revue adverse et revue critique

## Méthode

La revue indépendante a comparé le code à la spécification. Le tableau présente les écarts constatés, les corrections et leurs vérifications.

| Priorité | Constat | Suite et vérification |
|---|---|---|
| Critique | L’écran de candidature annonçait un succès avant l’API. Il transmettait `visible` et du texte dans `letter`, deux champs incompatibles avec le sérialiseur. | Expo envoie l’identifiant du CV, `letter_text` et `share_profile`. Les questions utilisent le type réel. Les pièces jointes passent par les routes du brouillon. L’interface garde le brouillon en cas de refus et attend l’identifiant serveur pour confirmer. TypeScript et lint ciblé exécutés. Le parcours navigateur reste à rejouer. |
| Haute | Une appartenance recruteur désactivée pouvait être choisie par le tableau de bord et le mixin de l’ATS. Un lecteur pouvait atteindre les actions d’écriture. | Réutilisation de la recherche d’appartenance active. Les écritures du rôle lecteur sont refusées. Tests de régression réussis. Une matrice complète des droits par action reste à valider avec le binôme. |
| Haute | L’écran expériences annonçait l’écriture avant confirmation et gardait une ancienne liste lorsque le serveur renvoyait une liste vide. | Attente de l’API avant mise à jour, prise en compte du résultat vide, identifiant serveur pour les nouveaux items et retour d’erreur. TypeScript et lint ciblé exécutés. |
| Haute | La spécification initiale assimilait une offre privée au brouillon, alors que le modèle prévoit un lien direct pour les offres non listées. | Conserver le fonctionnement explicite des liens non listés et corriger la spécification. Le rejet des brouillons est testé. La visibilité des catégories d’offres doit être confirmée pendant la revue humaine. |
| Moyenne | La règle de doublon ne mentionnait pas le retrait. Le serveur acceptait des valeurs numériques booléennes ou non finies et des objets dans des réponses textuelles. | Règle du retrait précisée. Validation serveur des types et des nombres finis. Régressions réussies. |
| Moyenne | Certains fichiers étaient reconnus d’après leur extension et un décodage permissif. | Suppression des replis PDF, DOCX et DOC par suffixe. Les DOCX doivent contenir les entrées requises et les textes utilisent un décodage strict. Les cas de données binaires renommées passent. Une validation approfondie de tous les anciens formats reste à prévoir. |
| Moyenne | La commande `seed_jobs` crée des offres listées et peut modifier des entreprises existantes. | Refus lorsque `DEBUG=False`, régression réussie. Utiliser exclusivement une base de démonstration isolée. |
| Moyenne | La redirection externe pouvait afficher la suite même avec un lien invalide ou un navigateur qui refuse l’ouverture. | Retour d’erreur et maintien sur l’étape si le lien est absent ou si l’ouverture échoue. TypeScript et lint ciblé exécutés. |

Repères · `mobile/src/features/candidature/`, `mobile/src/features/profil/screens/ExperiencesScreen.tsx`, `backend_v2/kenno/recruit_web/views.py`, `applications/services.py`, `jobs/api/views.py`, `core/files.py`.

## Checklist de remise

- **Dépendances** · versions repérées dans les manifestes. Le backend a tourné avec ses dépendances épinglées. La vérification exhaustive de l’actualité et des avis de sécurité reste à faire.
- **Validation et affichage** · cas de dates, questions et fichiers vérifiés. Les templates suivent l’échappement Django par défaut. Les usages spécifiques de rendu HTML restent à recenser.
- **Secrets** · les configurations d’exemple sont prévues pour Git. L’audit exhaustif de l’historique et des archives privées reste à mener par les titulaires. Les comptes et mots de passe réels sont exclus du dossier.
- **Droits d’accès** · isolation de profil, d’expérience et de candidature testée. Les permissions recruteur ont été resserrées. Couverture par rôle incomplète.
- **État fini** · la facturation, certaines intégrations OAuth et le prototype statique sortent du MVP. Les états vides et scénarios hors ligne restent à parcourir sur le frontend.
- **Code mort et doublons** · coexistence d’un prototype historique et de l’application Expo. Revoir les écrans et aides de démonstration avant de les inclure dans la remise officielle.
- **Maîtrise** · relecture et explication ligne par ligne à faire par les deux auteurs lors de la répétition.
