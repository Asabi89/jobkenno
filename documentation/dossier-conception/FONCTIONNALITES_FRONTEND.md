# Fonctionnalités frontend d’eKenno

Le frontend candidat utilise le même projet Expo pour le web et le mobile. Les interfaces recruteur et administration sont rendues par Django. Le prototype statique `frontend/` sert de référence visuelle.

## Organisation du client candidat

| Couche | Rôle |
|---|---|
| Expo SDK 58, React Native et TypeScript | Application candidate pour navigateur et appareils mobiles. |
| Expo Router · `mobile/src/app/` | Navigation par fichiers. Le navigateur arrive directement sur l’accueil des offres. |
| Modules · `mobile/src/features/` | Écrans d’authentification, d’onboarding, d’offres, de candidature, de profil et de suivi. |
| Composants · `mobile/src/shared/ui/` | Boutons, champs, sélecteurs, dialogues et retours d’erreur. NativeWind gère les styles et les thèmes. |
| API et session · `mobile/src/shared/` | Client HTTP commun, types OpenAPI et gestion de la session. SecureStore est utilisé sur mobile et le stockage du navigateur sur web. |

## Parcours et interaction avec le backend

| Écran | Comportement |
|---|---|
| Accueil, recherche et fiche | Lit les offres de l’API, applique les filtres et ouvre le détail. Le lien partagé vise la fiche candidat. |
| Inscription et connexion | Demande l’authentification ou la validation e-mail lorsqu’une action est réservée au candidat. |
| Onboarding | Charge les domaines, métiers et compétences. Le candidat peut renseigner ses préférences et importer un CV. |
| Profil | Affiche et modifie les informations et expériences. La date de naissance utilise un contrôle adapté à la plateforme. L’enregistrement d’une expérience attend la confirmation de l’API. |
| Dépôt et suivi | Sélectionne le CV, prépare le brouillon, envoie les réponses et affiche la confirmation après réception de l’identifiant serveur. Les offres externes redirigent vers leur source. |

**Écran → état du formulaire → requête API → confirmation ou message d’erreur**
