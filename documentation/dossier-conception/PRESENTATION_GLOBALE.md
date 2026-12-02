# eKenno
@ Cahier des charges fonctionnel
! Du CV aux offres pertinentes
eKenno est une plateforme de recherche d’emploi et de recrutement. Elle associe l’analyse de CV par l’intelligence artificielle à un score de correspondance expliqué pour aider chaque candidat à choisir les offres sur lesquelles concentrer ses démarches.

## 1. Contexte et besoin
Le candidat doit souvent ressaisir son parcours puis comparer manuellement des annonces rédigées avec des niveaux de détail variables. Le recruteur doit publier ses besoins et traiter les dossiers reçus pour chaque offre. eKenno réunit le profil, le catalogue et le suivi des candidatures dans un même service.

## Objectifs fonctionnels
| Objectif | Résultat attendu |
| Préparer le profil | Transformer le CV en propositions structurées que le candidat peut vérifier et corriger. |
| Orienter la recherche | Comparer le profil et les préférences aux critères d’une offre et expliquer le résultat. |
| Suivre la candidature | Permettre l’envoi d’un dossier pour une offre interne et donner accès à son suivi. |

## Utilisateurs
- Visiteur · consulte le catalogue et les fiches publiques.
- Candidat · complète son profil, explore les offres et suit ses candidatures.
- Recruteur · publie les offres de son entreprise et traite les dossiers associés.
- Administration · supervise les comptes, les entreprises et les offres depuis la console.

===

# Le parcours candidat
@ PÉRIMÈTRE FONCTIONNEL
## 2. De l’import du CV à la candidature
! Importer le CV → Relire le profil → Consulter le score → Choisir une offre → Postuler

### Étape 1 — Analyser le CV
Le serveur extrait le texte du document. L’IA structure les informations en expériences, formations et compétences. Le candidat obtient une proposition de profil qu’il peut relire et corriger avant l’enregistrement. Une lecture par règles peut prendre le relais lorsque l’IA est indisponible.

### Étape 2 — Préciser la recherche
Le candidat renseigne les éléments utiles au rapprochement, comme le métier recherché, les compétences, la zone géographique et les préférences de contrat. Il peut aussi parcourir le catalogue avec des filtres.

### Étape 3 — Comprendre la correspondance
Sur une fiche, le candidat peut consulter le score et sa décomposition par critère. La liste des compétences reconnues et manquantes aide à comprendre pourquoi une annonce correspond à son profil ou présente des écarts.

### Étape 4 — Déposer et suivre le dossier
Pour une offre interne ouverte, le candidat renseigne les éléments requis, choisit son CV, puis envoie son dossier. Il retrouve la candidature dans son espace. Pour une offre externe, la fiche dirige le candidat vers la source de l’annonce.

## Périmètre du produit
Le périmètre couvre le parcours candidat sur le web et sur mobile, ainsi que les espaces web du recruteur et de l’administration. La facturation et les paiements sont hors périmètre.

===

# Le moteur de matching
@ RÈGLES DE CALCUL
## 3. Un score de correspondance sur 100
Le moteur compare le profil enregistré et les préférences avec les données de l’offre. Il additionne les points obtenus sur six critères. Le métier et les compétences représentent ensemble 60 points.

| Critère | Maximum | Données comparées |
| Métier | 30 pts | Métier visé, domaine ou proximité des intitulés. |
| Compétences | 30 pts | Part des compétences attendues reconnues dans le profil. Le référentiel métier peut compléter les critères de l’offre. |
| Lieu | 15 pts | Distance, rayon souhaité ou télétravail. |
| Contrat | 10 pts | Type de contrat et préférences du candidat. |
| Expérience | 10 pts | Écart entre les niveaux d’expérience. |
| Salaire | 5 pts | Salaire proposé et minimum souhaité, lorsque la comparaison est possible. |

## Exemple de lecture du résultat
Si l’offre attend quatre compétences et que trois sont reconnues dans le profil, le critère Compétences apporte 22 points sur 30 après arrondi. Le détail indique les correspondances et la compétence manquante. Si l’offre ne précise aucun salaire, le moteur signale cette absence et applique une contribution neutre.

Le score aide le candidat à prioriser les offres. Le candidat décide de postuler et le recruteur décide des suites à donner au dossier.

===

# Règles et validation
@ CAHIER DES CHARGES FONCTIONNEL
## 4. Règles d’accès et de candidature
- Le profil et les candidatures privées sont accessibles au titulaire et aux rôles autorisés selon leur périmètre.
- Le recruteur traite les dossiers associés aux offres de son entreprise dans la limite de ses permissions.
- Une offre interne clôturée ou expirée ne permet plus l’envoi d’un dossier.
- Une candidature active empêche un nouvel envoi du même candidat pour la même offre.
- Le système contrôle les champs requis avant d’enregistrer le dossier.

## 5. Critères d’acceptation pour la démonstration
| Situation | Résultat attendu |
| Importer un CV avec une formation et une expérience | Les informations apparaissent dans leurs rubriques respectives. Le candidat peut les corriger avant de les enregistrer. |
| Ouvrir une offre avec un profil renseigné | Le détail présente le score, les critères et les compétences reconnues ou manquantes. |
| Consulter une offre sans salaire | Le détail indique que le salaire est non précisé. |
| Déposer un dossier complet sur une offre interne | Le candidat retrouve le dossier dans son suivi. Un recruteur autorisé peut le consulter. |
