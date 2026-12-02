# Journal des prompts eKenno

Ce journal présente les demandes techniques, les résultats vérifiés et les corrections apportées.

## Lancement et premiers parcours

| Intention | Demande | Résultat et verdict | Erreur, correction et justification |
|---|---|---|---|
| Délimiter les fonctions opérationnelles | Examiner les templates Django et Expo, repérer les écrans de démonstration et vérifier les parcours de chaque rôle. | **Audit réalisé.** Les tests PostgreSQL du rapport initial donnent huit réussites et un échec attendu. | Plusieurs écrans du prototype étaient accessibles mais utilisaient des données d’exemple. La vérification a distingué le prototype, les écrans livrés et les opérations effectivement observées. |
| Lancer le projet avec Docker | Démarrer l’API Django v2 et Expo avec Docker Compose, puis vérifier l’adresse de la console. | **Vérification partielle.** L’API a finalement répondu sur le port 8001. Le premier essai Compose a été bloqué par Docker Desktop. | La configuration Compose était valide alors que le moteur renvoyait une erreur. Les résultats du premier parcours navigateur ont été consignés avec leur environnement réel. |
| Vérifier le passage recruteur vers candidat | Inscrire un recruteur, faire approuver son entreprise, publier une offre et vérifier que le candidat peut la retrouver. | **Passage partiel.** Inscription, activation et approbation constatées dans Chrome. L’offre publiée répondait dans l’API candidate. | Le détail recruteur renvoyait 500 pour une offre sans ville. Des limites de ressources ont aussi empêché de terminer le parcours candidat dans le navigateur lors de cet essai. |
| Vérifier les contrôles d’accès | Tester l’ouverture des espaces et des actions privées depuis les rôles visiteur, candidat, recruteur et administration. | **Contrôles observés sur les scénarios testés.** Les favoris côté candidat déclenchaient la connexion et les sessions recruteur et administration étaient séparées. | Une page visible dans le prototype ne prouvait aucun contrôle serveur. Les refus d’accès ont été vérifiés indépendamment sur l’API. |
| Diagnostiquer les erreurs au démarrage Android | Examiner les exceptions des flux messages et entretiens au chargement de l’application. | **Cause repérée dans les traces.** La synchronisation accédait à `feed.changed()` avant l’initialisation de l’objet. | Le signalement distinguait deux erreurs d’exécution du simple avertissement sur un cycle d’imports. La vérification finale sur téléphone de ce scénario reste à documenter. |

## Parcours candidat et intégrations

| Intention | Demande | Résultat et verdict | Erreur, correction et justification |
|---|---|---|---|
| Fiabiliser la sauvegarde du profil web | Corriger les champs et menus qui ne fonctionnent pas comme sur mobile et vérifier que les informations enregistrées restent visibles. | **Vérifié sur le parcours testé.** Pays, ville et code postal retrouvés après réouverture et confirmés dans une deuxième session API. | Le formulaire utilisait une ancienne route de compte et pouvait masquer l’échec. La route a été corrigée et la confirmation repose sur la réponse du serveur. |
| Vérifier le sitemap des offres | Rendre les offres découvrables et examiner le problème de lecture du sitemap signalé dans Search Console. | **Vérifié côté serveur.** L’index et ses trois fichiers XML publics répondaient en HTTP 200. | Un fichier enfant vide était encore référencé. Il a été retiré de l’index. La nouvelle lecture par Google restait à confirmer. |
| Corriger la photo et la date de naissance | Afficher l’avatar dans les deux écrans du profil et rendre la date de naissance utilisable sur le web. | **Vérifié dans Chrome.** Une photo et une date ont été retrouvées après rechargement. | La photo restait locale et le sélecteur de date était invisible. L’image passe désormais par l’API et la date utilise un champ visible. |
| Alimenter le catalogue candidat | Vérifier le chargement des domaines et des métiers pendant l’onboarding, puis alimenter les suggestions de technologies. | **Vérifié en production.** Import de 14 domaines, 1 923 métiers et 70 technologies. | L’API répondait 200 avec une liste vide. Le contrôle a été complété par un comptage et des recherches ciblées. |
| Afficher les logos dans l’onboarding | Utiliser les logos du catalogue pour les technologies et vérifier la lisibilité du logo Kenno en mode sombre. | **Vérifié dans Chrome.** Les logos React et React Native s’affichaient. Le logo Kenno a été vérifié sur deux largeurs. | Une première compilation précédait la correction du lettrage. Une nouvelle compilation a été suivie d’un contrôle du rendu sur la version publiée. |
| Corriger le partage des offres | Faire ouvrir directement l’écran candidat de la même offre depuis le lien copié. | **Vérifié dans Chrome.** Le lien d’une offre réelle ouvre sa fiche candidate dans un nouvel onglet. | L’URL pointait vers la fiche destinée à l’indexation. Le contrôle a été rejoué en collant le lien réellement copié. |
| Corriger le classement des données du CV | Séparer les études des expériences professionnelles et vérifier l’enregistrement des compétences issues d’un CV. | **Vérifié sur un CV fictif.** Le stage et le master ont été séparés et React a été enregistré. L’exécution via DeepSeek a aussi été confirmée. | Le repli par règles pouvait interpréter une période d’études comme un emploi. La correction distingue les rubriques, et un test protège le cas d’un stage dans un établissement. |
| Vérifier la parité avec Android | Comparer les fonctionnalités de l’APK avec celles du web, en particulier le catalogue et le parcours CV. | **Écart confirmé.** Le paquet Android publié datait d’avant l’ajout de certains changements d’interface. L’API commune répondait. | La comparaison a distingué le code compilé dans l’APK du comportement serveur. Une nouvelle compilation a été soumise. L’essai du nouveau paquet sur téléphone reste à documenter. |

## Validation du MVP

| Intention | Demande | Résultat et verdict | Erreur, correction et justification |
|---|---|---|---|
| Vérifier le MVP après revue indépendante | Exécuter dix cas, comparer le code à la spécification et corriger les écarts retenus. | **API vérifiée.** Dix cas du MVP et dix régressions ont réussi. Le nouveau parcours Expo reste à vérifier au navigateur. | Expo pouvait annoncer un envoi refusé par Django. Les champs du brouillon ont été alignés sur le contrat et le client attend la confirmation du serveur. |
| Évaluer un changement de prompt | Comparer deux formulations pour classer les mêmes dix extraits fictifs de CV. | **Deux exécutions comparées.** DeepSeek Flash a obtenu 10/10 avec chacune des deux variantes. | Le jeu de vérification ne permet pas de mesurer un gain sur ces exemples, car les deux variantes atteignent le score maximal. |

## Sources et lacunes

Les entrées reposent sur les échanges disponibles et leurs résultats consignés. Les prompts privés du binôme, les brouillons et les étapes sans trace restent indisponibles. Les deux prompts exacts utilisés pour la comparaison sur dix extraits de CV sont conservés dans le fichier d’évaluation. [Résultats de l’évaluation](EVALUATION_PROMPT.md) · [Prompts et cas](evaluation-prompt.json)

## Cinq prompts réutilisables

1. **Spécification** · « Lis `{répertoires}` et `{consigne}`. Pour `{public}`, propose règles, MVP et exclusions. Relie chaque règle à un fichier et indique ce qui est rédigé après coup. »
2. **Contrat client-serveur** · « Compare `{écran}`, `{client}` et `{route}`. Liste méthode, champs, formats, permissions et erreurs. Propose un test qui échoue si le client annonce un succès sans confirmation serveur. »
3. **Vérification réelle** · « Pour la règle `{id}`, prépare un cas avec données fictives, action, résultat attendu et preuve en base. Exécute-le sur `{environnement_jetable}`. Rapporte la commande et son résultat exact. »
4. **Revue indépendante** · « Dans un contexte neuf, lis `{spec}` et `{code}`. Classe les écarts et risques vérifiables par gravité. Donne fichier, cas concret et correction. Reste en lecture seule. »
5. **Comparer deux prompts** · « Exécute `{prompt_a}` et `{prompt_b}` sur `{cas_figes}` avec le même `{modèle}`. Note chaque cas avec `{barème}`, rapporte les sorties et explique les limites de la comparaison. »
