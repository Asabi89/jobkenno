# Suivi de migration — prototype web → React Native

Plan complet : [`../frontend/docs/PLAN_REACT_NATIVE.md`](../frontend/docs/PLAN_REACT_NATIVE.md).
Règle : **1:1** — un élément est coché seulement quand il est identique au prototype
(comparaison côte à côte, mobile 390 px et ordinateur 1280 px).

Légende : `[x]` migré et vérifié · `[~]` en cours / partiel · `[ ]` à faire.

**Reprendre le travail** : prendre la première case `[ ]` de l’étape en cours, lire la source indiquée dans le
prototype, la reproduire dans le fichier cible, l’ajouter à l’écran Catalogue (`/catalogue`), comparer, cocher.

---

## Étape 0 — Socle ✅

- [x] Expo SDK 58 + TypeScript + expo-router (routes dans `src/app/`) — Migration vers Expo SDK 58 (React 19.3.0 / React Native 0.88.0)
- [x] NativeWind 4.2.7 / Tailwind 3.4.17 (même version que le CDN du prototype)
- [x] Jetons `tailwind.config.js` = `frontend/js/tailwind-config.js` (vérifié par diff ; seules les polices diffèrent, par nature)
- [x] Assets du prototype (60 fichiers) · polices Inter + Satoshi (OTF originaux, licence FFL)
- [x] Scripts `npm run check` (types + lint + tests) · `expo-doctor` 20/20

## Étape 1 — Fondations ✅ (reste : test sur téléphone, parité `BrandPanel` avec p06)

Source CSS : `frontend/css/components.css` · source JS : `frontend/js/components/*.js`.
Cible : `src/shared/ui/` (exportés par `src/shared/ui/index.ts`).

### Typographie
- [x] `Text` (police par graisse : Inter 400–700, Satoshi 500/700/900) — base `font-sans text-ink`
- [x] Classes `h-display`, `h-page`, `h-section`, `text-sub`, `label`, `link`, `error-text` → `typo.*`

### Boutons et icônes
- [x] `Icon` (Lucide, mêmes noms que le prototype, épaisseur de trait)
- [x] `Button` : `btn-primary`, `btn-outline`, `btn-pill`, `btn-ghost` (+ désactivé, appui = scale 0.98)
- [x] `IconButton` : `icon-btn`, `icon-btn-soft`

### Surfaces
- [x] `Card` (`card`, `card-soft`), `Tile` (`tile`, `tile-selected`), `DividerLabel` (`divider-label`)

### Formulaires
- [x] `Field` (`field`, `field-outline`, `field-error`, anneau jaune au focus) · `IconField` (icône + œil du mot de passe)
- [x] `FieldError` (`error-text`) · `Label` (`label`)
- [x] `SocialButtons` (forms.js) — marques SVG copiées à l'identique ; parité visuelle avec l'écran Inscription (p05)

### Puces, badges, sélection
- [x] `Chip` (`chip`, `chip-outline`, `chip-active`, `chip-soft-active`) · `MatchBadge` (`badge-match`)
- [x] `StatusPill` (status.js)
- [x] `CheckDot` · `Checkbox` · `Toggle`

### Alertes et marque
- [x] `toast()` + `ToastHost` (succès, avertissement, erreur, info — maquette ALERTSTYLE)
- [x] `Logo` (plat + dégradé, ours seul) — tracés de `brand.js` repris à l’identique

### Visuels
- [x] `MatchRing` · `MatchLocked` · `CompanyLogo` · `TechIcon` · `TwoToneTitle` · `PageHeading` · `UnderlinedLink` (`Visuals.tsx`)

### Coquille
- [x] `TopBar` · `TabBar` · `BottomCta` · `TopNav` (connecté / non connecté) · `CompanyCta` · `PublicFooter` (`Shell.tsx`)
- [~] `BrandPanel` : codé ; à comparer sur le vrai écran Connexion (p06) — impossible dans une page de test (le panneau du prototype est « sticky 100 vh »)
- [x] `AppShell` (`src/shared/layout`) : navbar ≥ 768 px, mise en page deux colonnes avec panneau jaune (pages « bare »),
      pages publiques sans panneau, garde d’accès + retour après connexion — vérifié dans le navigateur
- [ ] Largeurs de colonne 1040 / 920 / 760 / 560 et motif de l’accueil : faits avec chaque écran (étape 2+)

### Données et session
- [x] `src/mocks/demo.ts` : copie mot pour mot de `demo.js` (vérifiée par diff) ; images via `asset('assets/…')`
      (`src/mocks/assets.ts`, 56 images) ; `br()` pour les `<br>` des textes
- [x] Stockage `src/shared/storage/store.ts` (même API, même clé `kenno.ui.v1` ; `localStorage` SQLite synchrone
      sur iOS / Android via `expo-sqlite/localStorage/install`)
- [x] Session `src/shared/session` (pages privées, `requireAccount`, `goToAuth`, `takeReturn`) — vérifiée :
      `/favoris` non connecté → `/compte/favoris`, retour mémorisé

### Routes
- [x] Toutes les routes du prototype créées dans `src/app/` avec les **mêmes URL** (43 fichiers ; `ToMigrate`
      provisoire indique le fichier source du prototype). Migrer un écran = remplacer le contenu de son fichier.

### Catalogue
- [x] Écran `/catalogue` affichant chaque composant migré
- [x] Contrôle de parité du catalogue (web, 390 px) : logo, typographie, boutons, champs, puces, sélection,
      surfaces, alertes, visuels, coquille téléphone **identiques** au prototype
- [x] Contrôle de parité `/catalogue-ordinateur` (1280 px) : 3 navbars identiques
- [ ] Même contrôle sur un vrai téléphone Android / iPhone (Expo Go)

### Règles techniques établies à l’étape 1 (à respecter pour la suite)
- Toujours `Text` de `@/shared/ui` (jamais celui de react-native) : il applique la police par graisse, la couleur
  ink par défaut **sauf** si une couleur est donnée, la hauteur de ligne 1,5 du web et les `leading-*` /
  `tracking-[…em]` convertis en pixels.
- Un état (actif, sélectionné…) **remplace** les classes de couleur de base, il ne s’y ajoute pas
  (deux `bg-*` ensemble : c’est l’ordre du CSS qui gagne, pas l’ordre des classes).
- Icônes : `Icon` + registre `src/shared/ui/icons.ts` (seules les icônes du prototype sont embarquées ;
  `building-2` → `Building`, `circle-help` → `CircleQuestionMark` renommées dans Lucide 1.x).
- Ombres : propriété `boxShadow` native (RN ≥ 0.76), même valeur CSS que le prototype.
- Texte sans classe de taille = 16 px (taille du `<body>` web), pas les 14 px par défaut de React Native.
- Soulignés jaunes (`underline decoration-brand decoration-2 underline-offset-4`) : `UnderlinedLink`
  (trait de 2 px hors flux ; le soulignement natif n'a ni épaisseur ni décalage).
- Reproduire le rendu **réel** du prototype, même quand sa classe ne s’applique pas (ex. `h-7` battu par `h-9`
  dans son CSS : le bouton fait 36 px). Contrôle chiffré : écart de pixels < 0,5 % à chaque largeur.
- Classes : composer avec `cn()` (tailwind-merge, configuré pour qu’une taille `text-[…]` ne supprime pas `leading-*`) — une classe passée par l’écran **remplace** celle du composant
  (sinon NativeWind garde les deux et c’est l’ordre du CSS qui décide).
- Texte imbriqué (span dans un titre) : lui donner la même `leading-*` que le parent, comme l’héritage CSS.
- SVG (react-native-svg) : ni `rx`/`ry` de dégradé ni `gradientTransform` ne sont appliqués sur le web ; pour
  un dégradé elliptique, dessiner une `Ellipse` remplie d'un dégradé relatif à sa boîte. Tailles : préférer
  `useWindowDimensions` à `onLayout` (rendu dès la première image).
- Polices : imports Inter par graisse (`@expo-google-fonts/inter/400Regular`…), jamais la racine du paquet.
- Android / iOS : le `Text` partagé rétrécit et passe à la ligne comme dans le navigateur (`flexShrink: 1` par défaut,
  sauf classes `flex-*` / `shrink*`) et sans la marge de police d’Android. Sans ça, un libellé à côté d’une icône
  déborde de l’écran sur téléphone alors que le web est bon. Champs de saisie : toujours `style={inputStyle()}`.

## Étape 2 — Parcours public ✅ (reste : vue connectée de p07 / p24 / p08 à revoir après p06)
- [x] **p07 Accueil** — `src/features/offres/screens/AccueilScreen.tsx` · identique au prototype à 600 / 768 / 1280 px
      (non connecté) : en-tête mobile, recherche, filtres + menus, « Dernières offres », 2 colonnes (tablette),
      liste + aperçu (ordinateur), motif de fond, navbar transparente puis blanche au défilement ; interactions testées.
      Composants : `JobCard`, `JobPreview`, `SaveButton`, `SkillChips`, `HeroPattern`, favoris (`features/offres/saved.ts`).
      Motif de fond : densité mesurée bande par bande = prototype (écart < 0,1) ; masque en ellipses (voir règle SVG).
      Écart de pixels final 0,22–0,32 % (anticrénelage).
      À revoir connecté (badge % match, cloche, avatar) quand la connexion (p06) sera migrée.
- [x] **p24 Rechercher** — `src/features/offres/screens/RechercherScreen.tsx` (+ `search.ts`, `SearchCard`, `PreviewPane`) ·
      identique à 600 / 768 / 1280 px (écart de pixels 0,06–0,2 %, anticrénelage) ; recherche, langage naturel, filtres,
      récentes / populaires, aperçu ordinateur testés. Défaut **du prototype** reproduit tel quel : « à Paris » n’est pas
      reconnu comme ville (regex `` + lettre accentuée) — à corriger des deux côtés quand on le décidera.
- [x] **p08 Détail d’offre** — `src/features/offres/screens/OffreScreen.tsx` (routes `offre/[id]` et `offre/[id]/[tab]`) ·
      4 onglets identiques à 600 / 768 / 1280 px (non connecté, écart de pixels 0,18–0,43 %, anticrénelage) : en-tête,
      faits (3 colonnes séparées), onglets, barre d’actions (téléphone : pleine largeur ; tablette : boutons ≥ 220 px à droite,
      12 px au-dessus / 14 px dessous comme le prototype), panneau latéral collant (ordinateur).
      Testés : onglets + adresse (replaceState), enregistrer non connecté → /compte/favoris, connecté : repli des sections,
      Suivre / Suivie, tri des avis (mémorisé), Postuler → /postuler/:id. Le tri des avis est un bouton qui alterne
      les deux choix (le prototype a un <select> natif) — à revoir en même temps que les menus du formulaire (étape 4).
- [x] **p40 FAQ / Confidentialité / Conditions / Contact** — `src/features/infos/screens/InfosScreen.tsx` (routes `faq`,
      `confidentialite`, `conditions`, `contact`, `contact/[topic]`) · identiques à 600 / 768 / 1280 px (écart 0,02–0,28 %) :
      en-tête logo + Connexion (40 px du bord dès 768 px), colonne de 760 px, pied de page. Testés : FAQ dépliable (× jaune),
      lien Contact, formulaire (3 erreurs, sujet, /contact/recruteur présélectionne « Je suis recruteur », toast démo).
      Le sujet est une liste sous le champ (le prototype a un <select> natif, liste dessinée par le navigateur).
      Le premier champ en erreur prend le focus, comme le prototype (`Field` accepte `ref`).
- [x] **p41 Compte requis** — `src/features/compte/screens/CompteScreen.tsx` (routes `compte`, `compte/[reason]`) ·
      identique à 600 / 768 / 1280 px (écart 0,02–0,16 %). Testés : Créer mon compte → /inscription,
      Continuer à explorer → retour / accueil, garde des pages privées → /compte/:raison.
- [x] **p01 Intro** — `src/features/bienvenue/screens/IntroScreen.tsx` (route `bienvenue/[n]`) · 3 diapositives identiques
      à 600 / 768 / 1280 px (écart 0,00–0,02 % après correction du panneau de marque à l’étape 3).
      Panneau de marque par diapositive (`AppShell › asideFor`),
      illustration fondue dans le jaune (`mixBlendMode: 'multiply'`). Testés : Suivant, Passer → /connexion, C’est parti,
      balayage gauche / droite.

## Étape 3 — Authentification
- [x] **p06 Connexion** — `src/features/auth/screens/ConnexionScreen.tsx` · identique à 600 / 768 / 1280 px (écart 0,00–0,02 %).
      Testés : 2 erreurs + focus sur le premier champ, Entrée passe au mot de passe puis valide, « Mot de passe oublié » (toast),
      connexion → retour à la page demandée (/favoris → Compte requis → Connexion → /favoris), sinon /accueil.
- [x] **p05 Inscription** — `src/features/auth/screens/InscriptionScreen.tsx` · identique à 600 / 768 / 1280 px (écart 0,01–0,16 %).
      Testés : 4 erreurs + focus, mots de passe différents (focus sur la confirmation), conditions, liens Conditions /
      Confidentialité, boutons Google / Apple / LinkedIn (toast démo), création → /onboarding/objectif avec prénom / nom enregistrés.
      Mise en page commune : `features/auth/components/AuthLayout.tsx` (colonne de 560 px centrée **à côté** du panneau de marque).
      Corrigé au passage dans `BrandPanel` : hauteur de l’illustration = proportions de l’image (max 46 % de la hauteur),
      espacement des lettres du titre calculé sur sa vraie taille (le titre passait à la ligne trop tôt).
- [ ] Vérification e-mail (écran à dessiner)
- Session : les écrans lisent la connexion avec `useSignedIn()` (re-rendu à la connexion / déconnexion), jamais
  `isSignedIn()` pendant le rendu (le React Compiler peut garder l’ancien résultat : après connexion, la garde renvoyait
  encore vers Compte requis). `isSignedIn()` reste pour les gestionnaires d’événements.

## Étape 4 — Onboarding
- [x] **8 écrans** — `src/features/onboarding/` (+ `offres/components/MatchCard.tsx`) · identiques au prototype à 600 / 768 / 1280 px :
      p11 Objectif 0,04–0,08 % · p10 Métiers 0,08–0,18 % · p09 CV & compétences 0,02–0,17 % · p35 Import CV 0,01–0,04 % ·
      p14 Infos extraites 0,02–0,05 % · p13 Où et comment 0,06–0,10 % · p17 Récapitulatif 0,01–0,06 % ·
      p36 Premier matching 0,23–0,44 % (icône « coins » dessinée différemment par Lucide 1.x, comme sur p08).
      Commun : `OnboardingLayout` (en-tête Passer + progression 6 étapes, titre deux tons, barre « Continuer »),
      colonnes du prototype à côté du panneau de marque (`useBareMain` / `centred` dans `shared/layout/page.ts`),
      `Grid` (grille CSS : lignes de cellules égales), `FadedArt` (masque radial + multiply des illustrations, en SVG),
      `Blob` (coins elliptiques des icônes de métiers ajoutés, impossibles avec borderRadius).
      Testé de bout en bout (téléphone) : validations de chaque étape (toasts), choix enregistrés et repris dans
      le récapitulatif, recherche de métier + cas vide, onglets / « Voir plus » des compétences, retrait / ajout /
      « +N » des compétences extraites, niveau, ville (recherche), rayon, modes, contrats (Voir tous), date (sélecteur
      du navigateur, refus sans date), mobilité, premier matching (Pourquoi ?, onglets, Voir plus puis /accueil).
      Fichiers et dates : `expo-document-picker` (sélecteur système, contrôle PDF / DOCX / TXT et 5 Mo) et
      `@react-native-community/datetimepicker` (Android : dialogue système ; iOS : calendrier sous les options ;
      web : sélecteur du navigateur). Non testé : le choix réel d’un fichier (fenêtre système) ; le glisser-déposer
      du prototype sur le web n’est pas repris (la zone ouvre le sélecteur).

## Étape 5 — Candidature
- [x] **6 écrans** — `src/features/candidature/` (`apply.tsx` : brouillon par offre, en-tête 3 étapes, choix du CV, lettre type,
      enregistrement des candidatures, confirmation) · comparés **connecté** (page temporaire qui pose la session de démo
      des deux côtés, supprimée ensuite) à 600 / 768 / 1280 px :
      p16 Dossier 0,11–0,44 % · p15 Questions 0,01–0,02 % · p15 Récapitulatif 0,05–0,10 % · p20 Envoyée 0,03 % ·
      p18 Redirection 0,01 %. p19 (redirection, compte à rebours) : redirige seul au bout de 3 s, donc comparé à l’œil
      au même instant (identique).
      Mise en page commune des pages de l’app : `shared/layout/AppPage.tsx` (en-tête fixe sur téléphone, page entière
      qui défile dès 768 px, colonnes 1040 / 920 / 760 px, barre d’actions blanche à droite avec boutons ≥ 220 px).
      Testé : changer de CV, lettre générée depuis le profil (309/1000), visibilité, question obligatoire (erreur + toast),
      récapitulatif identique au prototype avec le même brouillon, envoi (candidature « 21 oct. 2026 », brouillon effacé),
      favori depuis « Envoyée », offre externe → Redirection → « à finaliser » → compte à rebours → /candidatures.
      `confirm()` du prototype : boîte du navigateur sur le web, `Alert` sur téléphone (non déclenché dans les tests
      automatiques, qui ne peuvent pas répondre à une boîte native). Pièces jointes : `expo-document-picker`.
- Règle : `Animated.View` n’est pas pris en charge par NativeWind — passer son apparence par `style` (la barre du
  compte à rebours était invisible avec `className`).
- Règle : un texte de l’utilisateur affiché en extrait (`line-clamp`) perd ses retours à la ligne comme en HTML
  (`replace(/\s+/g, ' ')`).

## Étape 6 — Espace candidat
- [x] **4 écrans** — `src/features/espace/screens/` · comparés connectés à 600 / 768 / 1280 px :
      p12 Favoris 0,05–0,07 % · p21 Candidatures 0,01 % · p34 Détail de la candidature 0,26–0,31 % ·
      p23 Notifications 0,17–0,24 %. Favoris : en-tête téléphone fixe comme l’Accueil (choix produit).
      Testé : retrait d’un favori (compteur + toast), ne plus suivre, suppression de recherche → état vide, filtres
      des candidatures (12 / 8 / 2 / 2), ouverture d’un détail, relance (2e refusée), onglet Notes enregistré,
      notifications : filtre, ouverture → lue + page cible, tout marquer comme lu (pastilles et compteur à 0).
      Communs ajoutés : `AppPage` (barre d’onglets, marge du bas, barre d’actions en ligne), `Grid` dans shared/ui,
      `useSavedIds()` (liste des favoris réactive).
- Icônes : `shared/ui/icons.ts` est désormais **généré depuis lucide-static 0.468.0**, la version que le prototype
  charge (lucide 1.x avait redessiné 69 des 123 icônes et supprimé `building-2`). Rendu par `createLucideIcon` de
  lucide-react-native. Écarts de pixels en baisse partout (ex. Détail d’offre 0,22 → 0,17 %). Pour ajouter une icône :
  relancer le générateur (scratchpad icongen2.mjs) : il reprend les icônes déjà inscrites + tout nom cité dans le JS
  du prototype qui est une icône lucide 0.468 (beaucoup sont choisies dans des tableaux).

## Étape 7 — Profil
- [x] **9 écrans** — `src/features/profil/screens/` · comparés connectés à 600 / 768 / 1280 px :
      p25 Profil 0,01–0,02 % · p22 Informations 0,08–0,16 % · p26 Mon CV 0,02–0,04 % · p27 Compétences 0,03–0,06 % ·
      p28 Expériences 0,05–0,06 % · p29 Lettres 0,11–0,23 % · p31 Préférences 0,11–0,24 % · p30 Alertes 0,03–0,06 % ·
      p39 Outils, 5 étapes (intro, comptes, gmail, connecte, connectes) 0,00–0,05 %.
      Testé : compétences (populaire, saisie, niveau, onglets, retrait), expériences (dupliquer, validations dont
      « fin avant début », mois, type, ajout, suppression), lettres (tri, lecture seule, principale, création +
      édition), préférences (métiers, secteurs, contrats, mobilité, mode, rayon au glisser, salaire min > max,
      enregistrement → retour au profil), alertes (pause, réglages, bandeau, création, suppression), Mon CV (principal,
      suppression refusée pour le principal, suppression), outils (sélection → Gmail → connecté → comptes,
      connexion / déconnexion), informations (validations, genre, lien), déconnexion (annuler / confirmer → /connexion).
      Les `confirm()` du prototype passent par le modal de l’app (bouton secondaire « Continuer »).
      Communs ajoutés : `OutlineField` / `PressField` / `SelectField` (tailles md, sm, xs) dans shared/ui/FormFields,
      `Slider` (input range tel que Chrome le dessine), `openMonthPicker` (pickDate), et dans profil/components
      `TipCard`, `OptionList`, `Sheet` (feuille du bas / dialogue centré dès 768 px).
      Session : `signOutTo(href)` — une déconnexion volontaire n’est plus rattrapée par la garde des pages privées.
      Téléchargement d’une lettre : fichier .txt sur le web, feuille de partage système sur téléphone.

## Étape 8 — Finitions
- [ ] Accessibilité · [ ] Performances · [ ] Erreurs réseau / hors ligne · [ ] Icône et splash Kenno · [ ] EAS Build

---

## Choix produit : écarts voulus avec le prototype (demandés le 22/10/2026)
Sur téléphone seulement (tablette et ordinateur restent identiques au prototype, revérifié) :
- Accueil : l’en-tête (logo + cloche / avatar) reste fixe pendant le défilement ; non connecté, la **cloche** remplace
  le bouton « Entreprise » (icône seule, sans bordure ni cercle, sans pastille ; elle mène à « Compte requis »).
- Connexion / Inscription : le pied de page (FAQ, Confidentialité…) se cale en bas de l’écran quand le formulaire est
  plus court, avec seulement la place de la barre système en dessous ; champs un peu plus espacés (Connexion :
  `mt-5` avant « Mot de passe » ; Inscription : `gap-3`) ; « Se souvenir de moi / Mot de passe oublié » passe à la
  ligne au lieu de déborder sur un écran étroit.
- Barre d’onglets : libellés sur une ligne (« Candidatures » rétrécit un peu au lieu de passer à la ligne).
- Icône de l’app et écran de démarrage : générés depuis les logos officiels du prototype (`frontend/assets/brand`,
  SVG non modifiés) — logo complet centré sur fond blanc (`assets/images/splash-logo.png`), ourson sur fond blanc pour
  l’icône (+ icône adaptative et monochrome Android). Visibles dans une application installée (build de
  développement ou EAS) ; Expo Go affiche sa propre icône.

## Plan de la suite (validé le 24/10/2026)
Même méthode que les étapes 2 à 7 : parité < 0,5 % avec le prototype, tests d’interaction, case cochée ici, captures.
Écrans candidat : 600 / 768 / 1280 px. Écrans console (Recruit, Admin) : 1536 (maquettes), 1280, 1024 (rail) et 375 px.
- **Lot A — fin du candidat** (étape 9 ci-dessous).
- **Lot B — socle console** `src/shared/console/` : sidebar 225 px (coins droits 18 px, liste qui tient sur les écrans
  bas) / rail 72 px (1024–1279) / tiroir (< 1024), panneau candidat (≥ 1440), barre du haut, changement d’espace,
  KPI, onglets, pastilles, tableaux (tableau ≥ 1024, cartes en dessous), graphiques `react-native-svg`. Page `/catalogue-console`.
- **Lot C — Recruit** (20 écrans), flux par flux : Dashboard → Jobs → Create a Job ; offre → Pipeline → fiche candidat ;
  Matching → Shortlist → Compare → Interviews → Evaluation → Offers → Hiring ; Talent Pool, Messages, Analytics, Team,
  Company / Career Page, Settings.
- **Lot D — Admin** (9 écrans), **application web séparée** : son propre dossier de routes choisi au build, jamais dans
  l’app des stores.
- **Lot E — finitions** + revue de sécurité + vrais téléphones.
Règles : données via `src/api/` uniquement (démo aujourd’hui, backend plus tard) ; mocks copiés mot pour mot de
`frontend/js/data` et vérifiés par diff ; rôles vérifiés à l’entrée de chaque espace (confort) mais la vraie protection
est côté serveur ; jetons dans `expo-secure-store` (natif) / cookie httpOnly (web Admin), jamais dans `kenno.ui.v1` ;
aucun secret dans `EXPO_PUBLIC_*` ; actions sensibles = confirmation + motif ; téléphone masqué, carte = marque + 4 chiffres.

## Étape 9 — Lot A : fin du candidat
- [x] **p00 Écran de démarrage** — `src/features/bienvenue/screens/SplashScreen.tsx` (route `/splash`) · logo officiel,
      barre de chargement 1,6 s, 3 formes jaunes tracées sur la maquette (dimensionnées sur la hauteur de l’écran).
      Ouvert une fois par lancement depuis l’adresse racine (`app/index.tsx` → `/splash`), juste après l’écran natif ;
      puis 1re visite → `/bienvenue/1`, sinon `/accueil`. Identique au prototype (capture à mi-chargement). Testé :
      `/` → `/splash` → `/bienvenue/1`, puis après les diapositives `/` → `/splash` → `/accueil`.
- [x] **p01 Nouvelles diapositives** — `IntroScreen.tsx` réécrit d’après `p01-intro.js` (maquette « the slide on
      welcome ») : illustrations `welcome-1..3.png`, logo, titre, texte, « Passer » · 3 points · flèche ronde.
      Écart 0,00–0,14 % à 600 / 768 / 1280 px (3 diapositives). « Passer » et la dernière flèche enregistrent
      `welcomeSeen`. Testé : 1 → 2 → 3 → Inscription. Les anciennes illustrations `intro-1..3` restent (non utilisées).
- [x] **Bandeau cookies** — `src/features/consent/CookieBanner.tsx`, monté dans `app/_layout` · sur toutes les pages
      sauf `/splash` et `/confidentialite`, jusqu’au choix (`cookieConsent`, même forme que le prototype).
      Écart 0,20 % (600), 0,59 % (768), 0,35 % (1280) : positions identiques au pixel ; le reste vient de la carte du
      prototype haute de 284,5 px (texte rendu à un demi-pixel). Testé : Personnaliser → interrupteur → Enregistrer
      (mesure d’audience enregistrée), Tout accepter, « En savoir plus » → Confidentialité.
      À décider avant la publication sur les stores : une app native n’a pas de cookies ; le texte est gardé identique
      à la maquette, mais il faudra parler de « traceurs / mesure d’audience » sur iOS / Android.
- [x] **En-tête : icône messages** — `shared/layout/HeaderActions.tsx` (cloche + messages avec le nombre de non-lus,
      remplace l’avatar) sur Accueil (grand format), Favoris, Entretiens ; navbar ≥ 768 px : icône messages entre la
      cloche et le profil (`TopNav` reçoit `unread` d’AppShell). Pages privées : `/entretiens`, `/messages`, `/parametres`.
- [x] **p44 Messages** — `src/features/messages/screens/MessagesScreen.tsx` (routes `messages/index`, `messages/[id]`) ·
      liste + conversation ; ≥ 1024 px la liste reste à gauche. Écart : liste 0,01–0,35 % ; conversation 0,16 % (600),
      0,85 % (768). **Écart voulu ≥ 768 px** : dans le prototype la conversation allonge toute la page (champ de saisie
      hors écran) ; ici elle tient dans la fenêtre, défile seule jusqu’au dernier message et garde le champ visible
      (ce que vise le code du prototype). Testé : envoi d’un message (gardé sur l’appareil), lecture → compteur
      3 → 2, invitation .ics (téléchargée sur le web, feuille de partage sur téléphone).
- [x] **p43 Entretiens** — `src/features/entretiens/screens/EntretiensScreen.tsx` (route `entretiens`) + carte « Mes
      entretiens » dans Candidatures · écart 0,01–0,36 % (Candidatures 0,01–0,35 %). Testé : filtres avec compteurs,
      « … » → Annuler (fenêtre de confirmation) → À venir 4 → 3, Annulés 1 → 2 ; ajout à l’agenda (.ics).
- [x] **p45 Paramètres** — `src/features/profil/screens/ParametresScreen.tsx` (route `parametres`, bouton ⚙ du Profil) ·
      écart 0,00–0,22 %. Testé : interrupteurs, feuille Thème (choix enregistré dans `settings`), Données personnelles
      (export JSON : téléchargé / partagé), déconnexion avec confirmation.
- [x] **p46 Aide** — `src/features/infos/screens/AideScreen.tsx` : `/faq` Centre d’aide, `/contact/:topic?` Nous
      contacter, `/conditions` Conditions · écart 0,01–0,39 % (Centre d’aide 0,27–0,35 %). Connecté, ces pages
      gardent la navigation de l’app (règle `infoInApp` du prototype, dans AppShell). Testé : recherche, « Voir toutes »,
      sommaire des conditions (saut à la section), erreurs du formulaire ; rien n’est envoyé (dit à l’écran).
      `InfosScreen` ne sert plus que `/confidentialite` (ses anciennes versions FAQ / Conditions / Contact restent dans le fichier).
- [x] **p42 Vérification e-mail** — pas de maquette : dessinée d’abord dans le prototype
      (`frontend/js/pages/p42-verification.js`, route `/verification`, même style que #5 / #6), puis migrée :
      `src/features/auth/screens/VerificationScreen.tsx`. Inscription → `/verification` → onboarding. Code à 6 chiffres
      (saisi ou collé), « Renvoyer » après 30 s, « Modifier l’adresse ». Démo : aucun e-mail envoyé, tout code à 6
      chiffres accepté (dit à l’écran) ; avec le backend, code généré et vérifié côté serveur (expiration, essais
      limités, renvoi limité). Écart 0,27 % (768), 0,10 % (1280) ; 600 px : 0,31 % au-dessus du pied de page (pied de
      page calé en bas sur téléphone, choix produit du 22/10). Testé : inscription → code incomplet (erreur) → 6
      chiffres → `/onboarding/objectif`, `emailVerified` enregistré.
- Données : `src/mocks/messages.ts`, `src/mocks/interviews.ts` (copies mot pour mot) lues via `src/api/messages.ts`,
  `src/api/interviews.ts` ; hooks `useMessages()` / `useInterviews()` (`src/api/live.ts`). Règle : les écrans lisent les
  valeurs **renvoyées par le hook**, jamais `unreadCount()` & co. pendant le rendu (le React Compiler gardait l’ancien
  compteur). Fichiers (.ics, export) : `src/shared/files.ts` (expo-file-system + expo-sharing, ajoutés).
- Icônes : registre régénéré depuis le prototype (210 icônes, dont celles de Recruit / Admin).
- [x] **p03 Mot de passe oublié** (maquettes `ecrana/1000391053 → 059`, traduites en français ; 054 = variante simple
      de 059, non reprise) — prototype `frontend/js/pages/p03-mot-de-passe.js` puis `src/features/auth/screens/MotDePasseScreen.tsx`
      (routes `mot-de-passe/index`, `mot-de-passe/[step]` : e-mail, envoye, nouveau, modifie, lien-expire, erreur) ; lien
      « Mot de passe oublié ? » de Connexion. Sécurité : jamais d’indication sur l’existence d’un compte, lien valable
      30 min et une seule fois, **le nouveau mot de passe n’est jamais stocké** (seuls l’adresse et l’heure de la
      demande). Démo : aucun e-mail envoyé, « Ouvrir le lien de démo » ; « erreur » quand l’appareil est hors ligne.
      Boutons de l’app (pilule) au lieu des rectangles des maquettes. Écart : e-mail 0,02 % (1280) ; autres étapes
      0,39–1,04 % (1280), 1,1–2,5 % (600, dont le pied de page calé en bas, choix produit) — mêmes positions à 1–2 px
      près. Testé : adresse invalide, envoi, compte à rebours 60 s, 4 règles en direct, confirmation différente,
      réinitialisation, réutilisation du lien → « lien expiré ».
- [x] **Vraie version desktop (≥ 1024 px, demandes du 24/10)** — toutes les pages candidat sauf l’Accueil, et sans
      toucher la navbar (demande explicite) :
      - colonne de 1280 px pour toutes les pages de l’app (`useAppColumns` à partir de 1024 px ; prototype : règles
        `.is-app:not(.has-deco)`) ;
      - fil d’Ariane à la place de la barre téléphone : `TopBar crumbs={…}` (ses boutons d’action restent à droite du fil),
        `Breadcrumb` ; prototype : `crumbs(params)` de la page, ajouté par `main.js` ;
      - colonne de droite (`AppPage aside={…}`, gardée visible au défilement sur le web ; prototype : `desk(params)`,
        `.is-desk`) : résumé de l’offre (Postuler, redirection, candidature envoyée, détail de candidature),
        rubriques du profil (Informations, CV, Compétences, Expériences, Lettres, Préférences, Alertes, Outils,
        Paramètres), aide + support (Centre d’aide, Contact, Conditions), réglages (Notifications) —
        `shared/layout/DeskAsides.tsx`, `frontend/js/components/desk.js` ;
      - Paramètres et Aide : fil d’Ariane + titre 28 px, sans flèche retour ; Aide seulement connecté (déconnecté, la
        page publique reste en colonne) ; Offre : fil d’Ariane + colonne 1280 (sa colonne d’actions existait).
      Écart prototype / React Native à 1440 px : 0,01–0,43 % (offre 0,09 %, Postuler 0,43 %, profil 0,01–0,09 %,
      notifications 0,17 %, candidature 0,42 %) ; Accueil inchangé (0,28 %, comme avant) ; téléphone et tablette
      inchangés (0,2–0,8 %).

- [x] **Vraies pages desktop : Rechercher et Mon profil (retour du 24/10 : « juste étirées »)** — prototype puis RN :
      - Rechercher : ≥ 1024 px recherches récentes / populaires dans un menu sous la barre (au focus), résultats avec
        nombre + tri (Pertinence / Meilleur match, `searchSort`), aperçu à droite ; ≥ 1280 px colonne de filtres à
        gauche (contrat, mode, ville). Écart 0,36 % (1440), 0,41 % (1100), 0,02 % (600).
      - Mon profil : ≥ 1024 px colonne d’identité à gauche (photo 104 px, complétude, « Pour atteindre 100 % »),
        tuiles qui montrent leur contenu (CV principal, compétences, dernière expérience, préférences), autres options en
        cartes sur 2 colonnes. Écart 0,18 % (1440), 0,25 % (1100), 0,02 % (600).
      - Corrigé en route (RN) : champ de recherche à 36 px (flex-1 dans une colonne) ; menu dessiné sous la colonne de
        filtres (chaque View web est son propre niveau d’empilement : zIndex sur le bloc d’en-tête) ; le champ garde le
        focus après un choix (blur explicite, comme le prototype).

- [x] **Rechercher, retours du 24/10** : barre de recherche centrée comme l’Accueil (760 px, 58 px, blanche, bordure +
      ombre) ; colonne de filtres fixe au défilement comme l’aperçu (RN : `position: sticky` sur le web). Écart 0,36 % (1440),
      0,41 % (1100), 0,02 % (600).
- [x] **5 pages desktop revues** (prototype puis RN) : Messages sur la colonne de 1280 px (0,01 %), Compétences sur 2
      colonnes (0,50 %), Expériences et Lettres avec les actions à leur largeur, à droite (0,06 % / 0,32 %), Outils
      connectés en 2 parties (texte à gauche, illustration à droite, 0,01 %). Téléphone inchangé (0,11 %).

## Étape 11 — Fonctions « bientôt » à construire avant le backend (demande du 24/10/2026, lot C en pause)
Règle : tout ce qui affiche « bientôt » / « pas encore branché » devient une vraie fonction d’interface, prototype puis
React Native, avec les données gardées sur l’appareil (démo) derrière `src/api/` pour brancher le backend ensuite.
Les messages « (démo) » (e-mail envoyé, paiement, IA) restent : ce sont des actions serveur, elles seront branchées au
backend. Les fonctions IA ont une interface complète et une proposition locale par règles, signalée « démo, à relire ».
Ordre de travail (cocher au fur et à mesure ; « proto ✓ » = fait dans le prototype `frontend/`, « RN » = port React Native restant) :
- [x] 1. Formation : écran /profil/formation (liste, ajouter, modifier, supprimer) depuis la tuile du profil. — **proto ✓** (`p47-formation.js`, `desk.js`, tuile `p25`) · **RN ✓** (`features/profil/screens/FormationScreen.tsx`, route `app/profil/formation.tsx`, entrée `ProfileAside`, tuile + aperçu + « todo » dans `ProfilScreen`). Vérifié au rendu web du build RN (parité).
- [x] 2. Mon CV : menu ⋮ renommer / dupliquer / partager ; modèles de CV (galerie + aperçu) ; CV ciblé (choix d’offre). — **proto ✓** (`p26-mon-cv.js`) · **RN ✓** (`MonCvScreen.tsx` : menu ⋮ (aperçu/renommer/dupliquer/partager via `expo-clipboard`/télécharger via `saveTextFile`/principal/supprimer), galerie 4 modèles, CV ciblé (sélection d’offre → proposition locale « démo, à relire »), **aperçu natif** (`CvPreview`, pas de dépendance WebView) + `cvDocument()` pour le téléchargement HTML). tsc + lint OK ; **vérifié sur build web propre** (menu ⋮ 7 actions, CV ciblé = sélection d’offre + proposition, aperçu natif rempli depuis le profil).
- [x] 3. Lettres : bibliothèque de modèles ; archiver / supprimer ; adaptation à une offre. — **proto ✓** (`p29-lettres.js`) · **RN ✓** (`LettresScreen.tsx` : menu ⋮ par lettre (voir/modifier/principale/archiver-désarchiver/supprimer), en-tête ⋮ → « Lettres archivées (n) » + vue archives, galerie de 5 modèles, adaptation locale à une offre « démo, à relire »). tsc + lint OK ; **vérifié sur build web propre** (⋮ archive → liste 3→2, vue archives, 5 modèles, adaptation = 14 offres).
- [x] 4. Expériences : trier (date, type) et masquer une expérience du profil visible par les recruteurs. — **proto ✓** (`p28-experiences.js`) · **RN ✓** (`ExperiencesScreen.tsx` : feuille « Trier et masquer » (radios d’ordre + interrupteurs de visibilité), `ordered()`, badge « Masquée », `expSort`/`expHidden`). Testé au rendu web (tri plus-anciennes + masquage OK).
- [x] 5. Détail de candidature : retirer la candidature (confirmation, motif facultatif, statut « Retirée »). — **proto ✓** (`p34`, `apply.js`) · **RN ✓** (`CandidatureDetailScreen.tsx` : ⋮ → `confirm()` « Retirer cette candidature ? » → `withdrawApplication` (`apply.tsx`, liste `withdrawn` filtrée dans `allApplications`) → retour à /candidatures). **Vérifié build propre** (retrait → l’offre disparaît de Candidatures ; statut rejeté bloqué).
- [x] 6. Offre : signaler l’offre (motifs) ; masquer l’entreprise (liste gérée dans Paramètres). — **proto ✓** (`p08`, `jobs.js`, `p45`) · **RN ✓** (`features/offres/moderation.ts` : `reportedJobs`/`hiddenCompanies`/`visibleJobs` ; `OffreScreen.tsx` ⋮ → menu signaler (6 motifs) / masquer l’entreprise ; `visibleJobs` branché dans `AccueilScreen` + `search.ts` ; `ParametresScreen.tsx` section « Offres et entreprises masquées » (afficher / annuler)). **Vérifié build propre** (signalement enregistré, masquage → offres filtrées dans Rechercher, gestion Paramètres : afficher/annuler vident les listes).
- [x] 7. Favoris : menu ⋮ partager / comparer (2 à 3 offres côte à côte) / archiver. — **proto ✓** (`p12-favoris.js`) · **RN ✓** (`FavorisScreen.tsx` : menu ⋮ par offre → partager (`expo-clipboard` / `Share`), comparer (sélection 2–3 → tableau côte à côte en `ScrollView` horizontal : entreprise/match/contrat/lieu/télétravail/salaire/compétences), archiver/désarchiver + vue « archivées » + compteur d’onglet sur les favoris actifs). **Vérifié build propre** (tableau de comparaison 2 offres, archivage 3→2 + vue archives + désarchivage).
- [x] 8. Rechercher + Accueil : filtres avancés (salaire minimum, expérience, rayon) dans une feuille. — **proto ✓ sur Rechercher** (`p24-rechercher.js`) · **RN ✓** (`search.ts` : salaire (borne basse), niveau (titre senior/junior), rayon (département) dans `results()` + `filterCount` ; `RechercherScreen.tsx` : feuille « Filtres avancés » (3 groupes radio + réinitialiser). **Vérifié build propre** (≥ 50 k€ → seule Doctolib reste). **Accueil laissé tel quel** (demande « ne touche pas l’Accueil »).
- [x] 9. Entretiens : fiche « Préparer mon entretien » ; vue calendrier (mois). — **proto ✓** (`p43-entretiens.js`) · **RN ✓** (`EntretiensScreen.tsx` : `PrepSheet` (questions fréquentes selon le poste, à poser, conseils jour J, infos entreprise) ; `CalendarSheet` (grille mensuelle lundi-dimanche, pastilles par statut, navigation ‹ ›, liste du mois)). **Vérifié build propre** (calendrier Octobre 2024 = 11 entretiens, fiche prépa ouverte).
- [x] 10. Messages : pièces jointes (PDF, DOC, image, 10 Mo, sur l’appareil) ; menu ⋮ archiver / signaler / couper. — **proto ✓** (`p44-messages.js`, `data/messages.js`) · **RN ✓** (`api/messages.ts` : `sendAttachment` (métadonnées seules, 10 Mo max), `toggleArchived`/`toggleMuted` ; `MessagesScreen.tsx` : trombone → `expo-document-picker` → bulle pièce jointe, menu ⋮ couper/réactiver, archiver (+ vue « Archivées »), signaler ; icône muet dans la liste). **Vérifié build propre** (bulle pièce jointe, menu 3 actions, archivage → vue archives).
- [x] 11. Connexion / Inscription : Google, Apple, LinkedIn → écran d’autorisation du fournisseur (prêt pour OAuth). — **proto ✓** (`p48-oauth.js`) · **RN ✓** (`OAuthScreen.tsx`, route BARE `app/oauth/[provider].tsx`, panneau de marque dans `AppShell`, logos exposés via `PROVIDER_SVG` ; écran de consentement (logo fournisseur → Kenno, compte, 3 scopes, Autoriser / Annuler) ; « Autoriser » connecte en démo + retient `authProvider` ; boutons sociaux câblés dans `InscriptionScreen` et `ConnexionScreen`). **Vérifié build propre** (consentement rendu, Autoriser → connecté + /accueil, 3 boutons sur Connexion).
- [ ] 12. Paramètres : thème sombre / système ; langue anglaise.
  - **Thème sombre — proto ✓** (25/10/2026) : couleurs passées en variables CSS RGB (`tailwind-config.js` → `rgb(var(--c-x) / <alpha-value>)`), valeurs claires + palette sombre dans `index.html` (inline, avant peinture → pas de flash), overrides sémantiques (`bg-white`→surface, `bg-ink/30|45` restent sombres, texte sombre conservé sur les boutons `bg-brand`/`btn-primary`/`btn-pill`). Bascule Clair / Sombre / Système dans Paramètres (`utils/theme.js` `applyTheme`, « système » suit l’appareil). **Vérifié** : mode clair identique à l’octet près (canvas #FDFDFD, brand #FECE1D, ink #111), mode sombre cohérent (surfaces sombres, texte clair, boutons jaunes lisibles, overlays sombres), bascule en direct + persistée.
  - **Thème sombre RN ✓** (25/10/2026) : couleurs NativeWind en variables CSS (`tailwind.config.js` → `rgb(var(--c-x)/<alpha>)`, `darkMode: 'class'`, `white`→surface) ; valeurs claires + palette sombre sous `.dark` dans `src/global.css` ; palette JS découplée dans `shared/theme/tokens.ts` (`colors` clair + `darkColors` + `useColors()`), `Icon` prend la couleur du thème par défaut, boutons de marque en texte sombre (`Button.tsx`), `text-white`→`text-[#fff]` (reste clair) ; bascule via `shared/theme/theme.ts` (`colorScheme.set`) appelée au démarrage (`_layout.tsx`) et dans Paramètres. **Vérifié build propre** : mode clair identique à l’octet près (white #fff, ink #111, canvas #FDFDFD), mode sombre cohérent (Accueil + Paramètres : surfaces sombres, texte clair, boutons jaunes lisibles, icônes claires), bascule Clair/Sombre/Système OK + persistée, sans crash. *Bords connus* : ombres `shadow-card` peu visibles en sombre ; icônes à l’intérieur d’un bouton de marque restent claires (cas rares).
  - **Anglais (i18n) — infrastructure prototype ✓** (25/10/2026) : `frontend/js/utils/i18n.js` (`t('clé')` FR/EN depuis `settings.lang`, défaut FR ; `setLang()` recharge pour re-rendre tous les écrans ; clés manquantes → français → clé). **Appliqué et vérifié** : navigation (`ui.js` tabBar + topNav : Home/Search/Saved/Applications/Profile), Paramètres (`p45` : titres de groupes, lignes, thème/langue, déconnexion…) et Accueil (`p07` : salutation, tagline, recherche, filtres, « Recommandé » / « Tout voir »). Bascule FR↔EN testée (recharge). **Reste (progressif)** : le dictionnaire doit couvrir les ~47 autres écrans + composants partagés (fil d’Ariane, colonne profil, cartes d’offres, bandeau cookies, données `demo.js`) — chaque écran = ajouter sa section au dictionnaire + envelopper ses chaînes de `t()`.
  - **Anglais RN** : à faire (même approche : un `t()` RN + dictionnaire, bascule déjà reliée au `settings.lang`).
- [x] 13. Console (prototype maintenant, React Native avec les lots C / D) : **déjà des placeholders** dans le prototype — chaque action console (`r*`, `a*`) affiche un toast explicite décrivant la fonction à venir, ce qui satisfait « prototype maintenant ; React Native plus tard ». À porter en RN avec les lots C / D.
  Couvre : recherche globale, notifications, support ;
      Recruit — période du tableau de bord, menus ⋮, statut de l’offre (pause / clôture), aperçu de l’offre publiée,
      messagerie recruteur + pièces jointes + automatisations, éditeur d’offre et modèles, circuit d’approbation,
      planification et créneaux d’entretien, interviewers, retours d’équipe, onboarding (checklist, documents, profil),
      vivier (fiche, notes, import CSV), page carrière (couleurs, typo), intégrations, SSO, factures ;
      Admin — messagerie support, exports journalisés, création manuelle d’entreprise, facturation.

## Étape 10 — Lot B : socle console (Recruit / Admin)
- [x] **`src/shared/console/`** — d’après `frontend/js/components/console.js`, `admin.js` et les règles console de
      `components.css` :
      - `ConsoleLayout` : sidebar 225 px (coins droits 18 px ; écrans bas : entrées 38 px jusqu’à 900 px de haut, 34 px
        et aide réduite à son bouton jusqu’à 760 px, la liste défile seule au-delà), rail d’icônes 72 px (1024–1279 px, ou
        replié par ☰ dès 1280 px, choix gardé dans `consoleFold:<espace>`), tiroir sous 1024 px (fond, ✕, bouton retour
        Android), barre du haut 62 px (recherche, icône loupe sous 640 px, cloche, compte + « Demo: switch space »),
        espace Admin avec le logo vert et l’accent bleu marine ;
      - `blocks.tsx` : Head, Kpis, Tabs, Card, Panel, Pill, StatusPill, SkillTags, ConsoleButton (défaut / jaune / marine),
        ScoreRing, Person (photo ou initiales), Pager ;
      - `DataTable` : vrai tableau dès 1024 px (colonnes en parts `flex`, pas de largeur automatique en React Native),
        cartes en dessous (2 par ligne dès 768 px) ;
      - `charts.tsx` : LineChart (boîte de 560 unités du prototype, pleine largeur par ratio, sans mesure), Donut, Legend,
        HBars, `wave`.
      Les entrées de la sidebar annoncent les lots C / D tant que les écrans n’existent pas (aucun lien mort).
- [x] **`/catalogue-console`** — `src/features/console/screens/CatalogueConsoleScreen.tsx`, et la même page dans le
      prototype (`frontend/js/pages/c00-catalogue-console.js`, mêmes données) pour comparer. Écart : 0,81 % (1536),
      0,19 % (1100, rail), 0,28 % (768, tiroir). Testé : tiroir sur téléphone (ouvre / ferme), repli / dépli à 1366 px,
      les 14 entrées tiennent sur 1366 × 657, rail à 1100 px, graphique sur téléphone, aucun débordement.
- Règles apprises : NativeWind lit `leading-[1.15]` en rem quand la taille n’est pas dans la même `className` (titre à
  18,4 px au lieu de 34,5) → hauteurs de ligne en nombres (taille × ratio). Le panneau Browser n’envoie pas l’événement
  `visualViewport` « resize » quand il change de taille : React Native Web ne voit le nouveau format qu’après un
  rechargement (un vrai navigateur l’envoie).

## Nouveaux composants (maquettes ecrana/Ecrana, 22/10/2026)
- **Fenêtre de confirmation** — `shared/ui/Confirm.tsx` (`await confirm({ title, message, detail, icon, cancelLabel,
  confirmLabel })`, hôte `<ConfirmHost />` dans app/_layout), mesurée sur `modal.png` : carte blanche à 24 pt d’arrondi,
  cercle 80 pt #FEF3DA avec pastille « ! » jaune, titre 22 pt, 2 lignes (encre / gris), « Continuer » contour (libellé raccourci le 22/10) +
  bouton jaune, fond encre à 65 %. Fermeture : ✕, fond, bouton retour Android. Remplace les boîtes du navigateur /
  système : « Quitter la candidature ? » (texte de la maquette) et « Remplacer votre texte ? » (lettre générée).
  Vérifiée sur le web à la largeur de la maquette ; les deux boutons testés.
- **Barre d’onglets iPhone « Liquid Glass »** — `shared/ui/GlassTabBar.ios.tsx`, mesurée sur `navbar (1).png` :
  capsule flottante 75 pt, à 11 pt des bords et 26 pt du bas. Après retour (22/10) : **« Interactive Liquid Glass Tab
  Bar with Draggable Blob Indicator »** — indicateur plus petit, dans la capsule (bulle de verre clair, 4 pt de marge
  par onglet, 7 pt en haut / bas), icône active en **contour jaune** seulement. Toucher un onglet : la bulle glisse
  (ressort) puis la page s’ouvre. Appui long sur la barre : la bulle se soulève et suit le doigt en s’étirant selon la
  vitesse (goutte d’eau), au lâcher elle se cale sur l’onglet le plus proche (ressort) et l’ouvre
  (react-native-gesture-handler + reanimated, `GestureHandlerRootView` dans app/_layout). iOS 26+ : verre natif
  (`expo-glass-effect`) ; iOS plus ancien ou « Réduire la transparence » : flou (`expo-blur`). Android et web gardent
  la barre classique (`GlassTabBar.tsx` vide, rien de chargé). Les pages à onglets réservent sa hauteur en bas
  (`useTabBarSpace()`). Bundle iOS compilé ; **pas encore vu sur un iPhone**.
- `Button fit` / `Text adjustsFontSizeToFit` : sur téléphone, une ligne qui rétrécit (80 % min) ; sur le web le
  texte passe à la ligne comme dans le prototype (le navigateur couperait avec « … »). Utilisé pour « Relancer » /
  « Dupliquer la candidature » (débordait sur Android) ; sur les cartes du détail de candidature le titre laisse la
  place au bouton à sa droite.
- Règle : `Animated.View` ne prend aucune classe — tout son style passe par `style` (la carte de la fenêtre et la barre
  du compte à rebours étaient sans style avec `className`).

## Natif : règles apprises sur Android
- `expo-image` (et tout composant tiers stylé avec `className`) doit être enregistré dans `shared/ui/interop.ts`
  (`cssInterop`), **sur natif seulement** : sans ça les images n’avaient aucune taille sur Android (illustrations
  invisibles) ; sur le web l’enregistrement écrasait le `style` passé à côté (logos à 0 px).
- `Button` ne dépasse jamais son conteneur (`max-w-full`) ; un bouton posé à côté d’un élément fixe (anneau de match)
  prend `h-auto min-h-*` + un peu de padding vertical pour passer sur deux lignes au lieu de déborder (police
  Android un peu plus large). Onglets de l’offre : une ligne, réduction légère si besoin.
- Images préchargées pendant l’écran de démarrage (`app/_layout.tsx`, cache mémoire + disque d’expo-image, 5 s max) :
  dans Expo Go chaque image vient sinon du PC par le Wi-Fi à sa première apparition. Une application installée
  les embarque.

## Écarts connus entre web et natif (à traiter écran par écran)

| Prototype (web) | Équivalent natif retenu |
|---|---|
| `:hover` | aucun équivalent tactile ; conservé sur le web via `web:` si besoin |
| `:focus-within` + `ring` | bordure-anneau superposée (sans décaler la mise en page) |
| `grid` | `flex-row flex-wrap` avec largeurs fixes, même rendu |
| `sticky` | en-tête hors du `ScrollView` / `stickyHeaderIndices` |
| `before:` / `after:` | éléments `View` réels |
| ombre double `shadow-card` | `boxShadow` natif (RN ≥ 0.76) : même valeur CSS |
| `mix-blend-multiply` (illustrations) | `mixBlendMode: 'multiply'` sur la vue qui contient l’image (RN ≥ 0.77) : le fond blanc de l’illustration disparaît dans le jaune du panneau |
