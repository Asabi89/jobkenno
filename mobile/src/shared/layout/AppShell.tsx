import { router, usePathname, type Href } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { syncInterviewsFromBackend } from '@/api/interviews';
import { syncMessagesFromBackend, useMessages } from '@/api/messages';
import { SLIDES, slideIndex } from '@/features/bienvenue/screens/IntroScreen';
import { CompteScreen } from '@/features/compte/screens/CompteScreen';
import { avatarSource } from '@/features/profil/profile';
import { asset } from '@/shared/assets';
import { privateReason, rememberReturn, setCurrentPath, takeLeaving, useSession, useSignedIn } from '@/shared/session';
import { BrandPanel, TopNav, useBreakpoint, type Aside } from '@/shared/ui';

import { NavScrollContext } from './page';

/**
 * App shell — the prototype's main.js:
 * - « bare » pages (welcome, auth, onboarding, info pages) use the split layout with the yellow brand panel (≥ 768 px);
 * - the other pages get the horizontal navbar (≥ 768 px); phones show each page's own bars;
 * - pages with a background decoration (home) get a transparent navbar laid over the page, solid once scrolled;
 * - signed-out visitors opening a personal page are sent to the account page, then back after login.
 */
const BARE = [/^\/bienvenue/, /^\/inscription/, /^\/verification/, /^\/mot-de-passe/, /^\/connexion/, /^\/oauth/, /^\/onboarding/, /^\/premier-matching/, /^\/(faq|confidentialite|conditions|contact)(\/|$)/];
/** Kenno Recruit / Kenno Admin console pages (prototype main.js CONSOLE). */
const CONSOLE = /^\/(recruit|admin|catalogue-console)(\/|$)/;
/** Public pages without the brand panel: one centred column (prototype `panel: false`). */
const NO_PANEL = [/^\/(faq|confidentialite|conditions|contact)(\/|$)/, /^\/compte(\/|$)/];
/** Pages with a `decoration` (p07 Accueil). */
const DECO = [/^\/$/, /^\/accueil$/];

/** Brand panel content per page (prototype `aside`): the welcome slides show their own illustration. */
function asideFor(path: string): Aside {
  if (path.startsWith('/connexion'))
    return { img: asset('assets/illu/login.png'), title: 'Content de vous', titleAccent: 'revoir !', text: 'Vos offres, vos candidatures et vos matchs vous attendent.' };
  if (path.startsWith('/inscription'))
    return { img: asset('assets/illu/signup.png'), title: 'Votre futur job', titleAccent: 'vous cherche déjà.', text: 'Créez votre compte en une minute. Le reste, Kenno s’en occupe.' };
  if (path.startsWith('/mot-de-passe'))
    return { img: asset('assets/illu/login.png'), title: 'Pas de panique,', titleAccent: 'ça arrive.', text: 'Un lien par e-mail, un nouveau mot de passe, et vous revoilà.' };
  if (path.startsWith('/verification'))
    return { img: asset('assets/illu/sent.png'), title: 'Plus qu’une', titleAccent: 'petite étape.', text: 'On vérifie que cette adresse est bien la vôtre, pour protéger votre compte.' };
  if (path.startsWith('/oauth'))
    return { img: asset('assets/illu/login.png'), title: 'Un compte,', titleAccent: 'un seul clic.', text: 'Connectez-vous avec un compte que vous avez déjà. Rapide et sûr.' };
  const intro = path.match(/^\/bienvenue\/?([^/]*)/);
  if (!intro) return {};
  return {
    img: asset(SLIDES[slideIndex(intro[1])].img),
    title: 'Bienvenue sur',
    titleAccent: 'Kenno.',
    text: 'L’app qui trouve les offres tech faites pour vous, et vous explique pourquoi.',
  };
}

export function AppShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { md } = useBreakpoint();
  const hasSession = useSignedIn();
  const session = useSession();
  const signedIn = hasSession && session.data?.email_verified === true;
  const mustVerify = hasSession && session.data?.email_verified === false && path !== '/verification';
  const checkingSession = hasSession && session.isPending;
  const { unread } = useMessages();
  const reason = signedIn ? '' : privateReason(path);
  // Scroll state belongs to the page it was measured on: a new page starts « not scrolled ».
  const [scroll, setScroll] = useState({ path, scrolled: false });
  const scrolled = scroll.path === path && scroll.scrolled;
  const setScrolled = (value: boolean) => setScroll({ path, scrolled: value });

  useEffect(() => {
    // AppShell mounts after token hydration and refreshes or clears feeds on sign-in changes.
    void syncMessagesFromBackend();
    void syncInterviewsFromBackend();
  }, [signedIn]);

  useEffect(() => {
    setCurrentPath(path);
    // Consumed on the first run after signOutTo(), whichever of path / sign-in state updates first.
    const leaving = takeLeaving();
    if (mustVerify) {
      router.replace('/verification' as Href);
    } else if (reason && !leaving && !checkingSession) {
      rememberReturn(path);
      router.replace(`/compte/${reason}` as Href);
    }
  }, [path, reason, mustVerify, checkingSession]);

  if (mustVerify || checkingSession) {
    return <View className="flex-1 bg-canvas"><View style={{ display: 'none' }}>{children}</View></View>;
  }

  // Help, contact and terms are public pages; signed in, they keep the app navigation (prototype main.js infoInApp).
  const infoInApp = signedIn && /^\/(faq|conditions|contact)(\/|$)/.test(path);
  const bare = !infoInApp && BARE.some((re) => re.test(path));
  const panel = bare && !NO_PANEL.some((re) => re.test(path));
  const deco = DECO.some((re) => re.test(path));

  const content = reason ? <CompteScreen reason={reason} /> : children;

  // The splash covers the whole window at every size (prototype: fixed inset-0 over the page).
  // The splash and the console spaces (Recruit, Admin: their own sidebar + top bar) cover the whole window.
  if (!md || path === '/splash' || CONSOLE.test(path)) return <View className="flex-1 bg-canvas">{content}</View>;
  if (bare) {
    return (
      <View className="flex-1 flex-row bg-canvas">
        {panel && <BrandPanel {...asideFor(path)} />}
        <View className="min-w-0 flex-1">{content}</View>
      </View>
    );
  }
  const nav = <TopNav path={path} signedIn={signedIn} avatar={avatarSource()} unread={unread} transparent={deco} scrolled={scrolled} />;
  return (
    <NavScrollContext.Provider value={setScrolled}>
      <View className="flex-1 bg-canvas">
        {deco ? (
          <>
            {/* The page draws its decoration from y = 0, under the navbar (prototype #deco). */}
            <View className="min-h-0 flex-1">{content}</View>
            <View className="absolute inset-x-0 top-0 z-30">{nav}</View>
          </>
        ) : (
          <>
            {nav}
            <View className="min-h-0 flex-1">{content}</View>
          </>
        )}
      </View>
    </NavScrollContext.Provider>
  );
}
