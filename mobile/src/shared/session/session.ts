/**
 * Session réelle : connecté = jetons valides du serveur ; le profil de session vient de GET /auth/session/.
 * Un visiteur peut parcourir les offres ; les fonctions personnelles demandent un compte et ramènent ensuite
 * à la page d'origine.
 *
 * Déconnexion : le jeton de session est révoqué côté serveur, puis tout ce que l'appareil garde du compte est
 * effacé (jetons, cache des données, stockage local hors préférences d'affichage).
 */
import { useQuery } from '@tanstack/react-query';
import { router, type Href } from 'expo-router';
import { useSyncExternalStore } from 'react';

import { api, onSessionExpired } from '@/shared/api/client';
import { queryClient } from '@/shared/api/query';
import { getTokens, onTokensChange, setTokens } from '@/shared/api/tokens';
import type { Schema } from '@/shared/api/types';
import * as store from '@/shared/storage/store';

export type SessionUser = Schema<'SessionUser'> & { onboarding_done?: boolean };
export type AuthPayload = { access: string; refresh: string; user: SessionUser };

export const SESSION_KEY = ['session'] as const;

export const isSignedIn = () => getTokens() !== null;

/** Synchronise l'utilisateur de session dans le store local pour que `me()` ait toujours le vrai prénom/nom/email. */
export function syncSessionUserToStore(user: SessionUser | undefined | null) {
  if (!user) return;
  const firstName = user.first_name || (user.full_name ? user.full_name.split(' ')[0] : '') || '';
  const lastName = user.last_name || (user.full_name ? user.full_name.split(' ').slice(1).join(' ') : '') || '';
  store.set('user', {
    ...store.get<Record<string, any>>('user', {}),
    ...user,
    firstName,
    lastName,
  });
  const currentProfile = store.get<Record<string, any>>('profile', {});
  const safeProfileFirst = currentProfile.firstName === 'Candidat' ? '' : currentProfile.firstName;
  store.set('profile', {
    ...currentProfile,
    firstName: firstName || safeProfileFirst || '',
    lastName: lastName || currentProfile.lastName || '',
    email: user.email || currentProfile.email || '',
    phone: user.phone || currentProfile.phone || '',
  });
  if (user.onboarding_done) {
    store.set('onboardingDone', true);
  }
}

/** Après inscription / connexion / OAuth : enregistre les jetons et le profil renvoyés par le serveur. */
export async function signIn(payload: AuthPayload, { remember = true }: { remember?: boolean } = {}) {
  syncSessionUserToStore(payload.user);
  await setTokens({ access: payload.access, refresh: payload.refresh }, remember);
  queryClient.setQueryData(SESSION_KEY, payload.user);
}

/** Espace d'arrivée selon le rôle. L'espace recruteur est désormais une appli web Django (/recruteur) : l'app mobile est réservée aux candidats, donc un recruteur retombe sur l'accueil candidat. */
export function homeFor(user: (Pick<SessionUser, 'role'> & { onboarding_done?: boolean }) | undefined) {
  if (user?.role === 'recruiter') return '/accueil';
  // L'espace admin est désormais une console web Django (/console). L'app mobile est réservée aux candidats.
  if (user?.role === 'admin') return '/accueil';
  if (
    user?.role === 'candidate' &&
    user.onboarding_done === false &&
    !store.get<boolean>('onboardingDone', false) &&
    !store.get<boolean>('onboardingSkipped', false)
  ) {
    return '/onboarding/objectif';
  }
  return '/accueil';
}

/** Préférences d'affichage conservées après la déconnexion (rien qui concerne le compte). */
const KEEP_AFTER_SIGN_OUT = ['cookieConsent', 'welcomeSeen'];

async function purgeDevice() {
  const keep = Object.fromEntries(KEEP_AFTER_SIGN_OUT.map((k) => [k, store.get<unknown>(k, undefined)]));
  store.reset();
  for (const [k, v] of Object.entries(keep)) if (v !== undefined) store.set(k, v);
  queryClient.clear();
  await setTokens(null);
}

export async function signOut() {
  const tokens = getTokens();
  if (tokens) {
    try {
      await api.post('/auth/logout/', { refresh: tokens.refresh }, { auth: false });
    } catch {
      /* hors ligne : le jeton expirera ; l'appareil est purgé quoi qu'il arrive */
    }
  }
  await purgeDevice();
}

/**
 * Déconnexion depuis une page privée : le garde des pages privées ne doit pas renvoyer vers
 * /compte/… pendant qu'on quitte la page ; il laisse passer une fois.
 */
let leaving = false;

onSessionExpired(() => {
  leaving = true;
  void purgeDevice().then(() => router.replace('/session-expiree' as Href));
});

export async function signOutTo(href: string) {
  leaving = true;
  await signOut();
  router.replace(href as Href);
}
export function takeLeaving() {
  const was = leaving;
  leaving = false;
  return was;
}

/** État connecté pour l'affichage (re-rend à la connexion / déconnexion). */
export function useSignedIn() {
  return useSyncExternalStore(onTokensChange, isSignedIn, isSignedIn);
}

/** Profil de session (nom, rôle, entreprise, vérification e-mail…), servi par le serveur. */
export function useSession() {
  const signedIn = useSignedIn();
  return useQuery({
    queryKey: SESSION_KEY,
    queryFn: async () => {
      const user = await api.get<SessionUser>('/auth/session/');
      syncSessionUserToStore(user);
      return user;
    },
    enabled: signedIn,
    staleTime: 60_000,
  });
}

/** Pages qui demandent un compte, avec la raison affichée sur la page « compte requis ». */
const PRIVATE: [RegExp, string][] = [
  [/^\/postuler/, 'postuler'],
  [/^\/offre\/[^/]+\/redirection/, 'postuler'],
  [/^\/favoris/, 'favoris'],
  [/^\/(candidatures|entretiens|messages)/, 'candidatures'],
  [/^\/notifications/, 'notifications'],
  [/^\/alertes/, 'alertes'],
  [/^\/(profil|outils|parametres)/, 'profil'],
];

export function privateReason(path: string) {
  return PRIVATE.find(([re]) => re.test(path))?.[1] || '';
}

export const rememberReturn = (path: string) => store.set('returnTo', path);

/** Où aller après la connexion : la page demandée, sinon `fallback`. */
export function takeReturn(fallback: string) {
  const path = store.get('returnTo', '');
  store.set('returnTo', '');
  return path || fallback;
}

let currentPath = '/';
export function setCurrentPath(path: string) {
  currentPath = path;
}

/**
 * Ouvre la connexion ou l'inscription en retenant la page courante (sauf si c'est déjà une page de compte),
 * pour y revenir une fois connecté.
 */
export function goToAuth(target: 'connexion' | 'inscription' = 'connexion') {
  if (currentPath && !/^\/(compte|connexion|inscription|verification|mot-de-passe|oauth|bienvenue)/.test(currentPath)) {
    rememberReturn(currentPath);
  }
  router.push(`/${target}` as Href);
}

/**
 * Redirige l'utilisateur invité vers la page compte requis avec la raison correspondante.
 */
export function requireAccount(reason: string = 'compte', returnPath?: string) {
  if (returnPath) {
    rememberReturn(returnPath);
  } else if (currentPath && !/^\/(compte|connexion|inscription)/.test(currentPath)) {
    rememberReturn(currentPath);
  }
  router.push(`/compte/${reason}` as Href);
}
