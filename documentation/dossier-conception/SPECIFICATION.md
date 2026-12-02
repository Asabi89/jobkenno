# Spécification fonctionnelle eKenno

## Contexte et périmètre

eKenno aide une personne à retrouver une offre pertinente, à préparer une candidature et à en suivre l’avancement. Un recruteur peut publier une offre et traiter ses candidatures. La console permet à l’équipe de la plateforme de superviser les comptes et les contenus.

Cette spécification décrit les fonctionnalités et les règles métier d’eKenno. Elle délimite le parcours qui sera présenté lors de la démonstration.

## Acteurs et périmètre

| Acteur | Fonctionnalités |
|---|---|
| Visiteur | Parcourir, filtrer et lire les offres publiques et consulter les entreprises publiques. |
| Candidat vérifié | Gérer son profil, ses expériences, ses compétences, ses préférences et ses CV. Enregistrer des offres, déposer une candidature interne, suivre ses candidatures et accéder à ses échanges. |
| Recruteur autorisé | Gérer une entreprise et les offres de son périmètre, consulter les candidatures associées, traiter leur avancement et organiser des entretiens. |
| Administration | Utiliser la console réservée au personnel pour consulter les comptes, les entreprises et les offres, ainsi que traiter les éléments de modération pris en charge. |

## Périmètre du MVP

1. Partir d’un catalogue et ouvrir une fiche réelle. Une offre en brouillon n’est pas accessible à un visiteur.
2. Se connecter avec un compte candidat vérifié et retrouver son profil.
3. Créer, consulter, corriger et supprimer une expérience professionnelle. Les opérations sont persistées dans PostgreSQL.
4. Depuis une offre interne disponible, créer puis finaliser une candidature et la retrouver dans le suivi. L’équipe recruteur autorisée peut la consulter.
5. Présenter un refus contrôlé, comme une date de fin antérieure à la date de début ou une tentative de consulter la candidature d’un autre compte.

## Règles métier

| ID | Règle observable |
|---|---|
| R01 | Les routes privées demandent une session valide. La validation e-mail conditionne les opérations privées contrôlées par l’authentification Django. |
| R02 | Le profil candidat appartient à son titulaire. Les écritures et lectures privées ne doivent pas permettre de cibler les objets d’un autre candidat. |
| R03 | Une expérience possède un intitulé et une date de début. Sa date de fin ne précède pas le début et un poste en cours suit les règles du sérialiseur. |
| R04 | Le catalogue public et les sitemaps excluent les offres non listées. Une offre publiée en mode privé est accessible à qui possède le lien direct. Une fiche clôturée ou expirée peut rester consultable par lien direct sans permettre l’envoi. Une offre externe conserve sa source et utilise un parcours de redirection. |
| R05 | Une candidature interne est liée à une offre et à un candidat. Un nouvel envoi pour le même couple est refusé tant que la candidature précédente est active. Un retrait permet de postuler à nouveau. L’envoi exige le respect des champs et questions requis par l’offre. |
| R06 | Le recruteur accède aux éléments de son entreprise selon son appartenance et ses permissions. Les échanges privés sont réservés aux participants autorisés. |
| R07 | Les fichiers sont contrôlés par type et taille. Les URL de téléchargement privées sont signées et expirent. |
| R08 | Les domaines, métiers et compétences sont alimentés par les référentiels importés. La correspondance avec une offre s’appuie notamment sur le profil et les préférences disponibles. |
| R09 | L’import CV propose des informations structurées. L’extraction externe utilise une configuration serveur et une méthode intégrée peut prendre le relais. Les données proposées doivent être relues. |
| R10 | Les écrans présentent les états de chargement, de résultat vide et d’erreur là où ils sont implémentés. La couverture exhaustive de ces états reste à vérifier par parcours. |

## Hors périmètre du MVP et état des extensions

- **Implémentées hors démonstration minimale** · favoris, préférences détaillées, catalogues métiers, notifications, messages, espaces recruteur et administration.
- **Dépendantes d’une configuration** · DeepSeek, Google Places, SMTP et certains importateurs d’offres. Leur présence dans le code ne prouve pas qu’un environnement neuf dispose de leurs identifiants.
- **Partielles ou prévues** · facturation et paiements, OAuth Google et Microsoft de l’espace recruteur. Le prototype statique `frontend/` contient des données de démonstration et reste hors du parcours livré par Expo et Django.
- **Données de démonstration** · Django dispose de la commande `seed_jobs`, à réserver à une base de développement isolée. Les offres qu’elle génère peuvent être publiques dans cet environnement.
- **Hors périmètre pédagogique** · exhaustivité des sources d’offres, validation de l’ensemble des appareils et audit de production complet.

## Emplacement réservé à la spécification manuscrite

**À compléter par le binôme.** Insérer la photo originale, la date et les initiales des auteurs. Si elle est introuvable, l’indiquer à l’enseignant. Après insertion, comparer la photo à ce document et consigner les oublis dans les deux sens.
