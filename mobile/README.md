# Kenno — application React Native

Migration **1:1** du prototype web (`../frontend`) : tous les écrans, composants et styles, à l’identique.
Plan, inventaire et contrôle de parité : [`../frontend/docs/PLAN_REACT_NATIVE.md`](../frontend/docs/PLAN_REACT_NATIVE.md).

## Stack

Expo SDK 57 · React Native 0.86 · TypeScript · expo-router · NativeWind 4.2.7 (Tailwind **3.4.17**, même version
que le CDN du prototype) · react-native-svg · lucide-react-native · Inter (@expo-google-fonts) · Jest (jest-expo).

## Lancer

```bash
npm install
npm run web        # navigateur
npm run android    # Expo Go / émulateur Android
npm run ios        # Expo Go (iPhone) — build iOS local : macOS requis
```

## Vérifier

```bash
npm run check      # typecheck + lint + tests
npx expo-doctor    # dépendances et configuration
```

## Structure

```
src/
├─ app/            routes expo-router (un fichier = un écran ; _layout.tsx = navigateur)
├─ features/       une fonctionnalité par dossier : offres, candidature, auth, onboarding, profil,
│                  favoris, candidatures, notifications, alertes, outils, infos
├─ shared/         ui (composants migrés), theme (jetons, polices), api, session, storage, lib
├─ mocks/          données de démo du prototype (jusqu’au branchement des endpoints)
└─ global.css      directives Tailwind (NativeWind)
assets/            copie exacte de ../frontend/assets + icônes de l’app
tailwind.config.js jetons copiés 1:1 de ../frontend/js/tailwind-config.js
```

## Règles

- Les jetons de `tailwind.config.js` et ceux du prototype doivent rester identiques.
- Les classes Tailwind du prototype se reprennent telles quelles ; les classes maison de
  `frontend/css/components.css` deviennent des composants de `src/shared/ui`.
- Installer une dépendance avec `npx expo install <paquet>` (versions compatibles avec le SDK).
- Polices : Inter (@expo-google-fonts) et Satoshi (fichiers OTF originaux de Fontshare dans `assets/fonts`, licence ITF FFL : ne pas modifier ni convertir les fichiers).
