/**
 * Vrai OAuth (§ 3.1) — l'app obtient une preuve d'identité chez le fournisseur, le serveur la vérifie :
 * - Google : code + PKCE sur téléphone (échangé ici contre le jeton d'identité), jeton d'identité direct sur le
 *   web ; le serveur vérifie la signature Google et que le jeton est bien destiné à Kenno ;
 * - Apple : connexion native iOS (jeton d'identité signé par Apple) ;
 * - LinkedIn : code d'autorisation échangé par le serveur (seul détenteur du secret).
 *
 * Identifiants publics à renseigner dans mobile/.env : EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
 * EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID, EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID, EXPO_PUBLIC_LINKEDIN_CLIENT_ID,
 * EXPO_PUBLIC_LINKEDIN_REDIRECT_URI (adresse https enregistrée chez LinkedIn, qui renvoie vers l'app).
 * Sans identifiant, le fournisseur est signalé « pas encore disponible », jamais simulé.
 */
import * as AppleAuthentication from 'expo-apple-authentication';
import * as AuthSession from 'expo-auth-session';
import * as Crypto from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import type { OAuthInput, OAuthProvider } from './api';

WebBrowser.maybeCompleteAuthSession();

const GOOGLE_DISCOVERY = {
  authorizationEndpoint: 'https://accounts.google.com/o/oauth2/v2/auth',
  tokenEndpoint: 'https://oauth2.googleapis.com/token',
};
const LINKEDIN_DISCOVERY = { authorizationEndpoint: 'https://www.linkedin.com/oauth/v2/authorization' };

function googleClientId() {
  return Platform.select({
    ios: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
    android: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
    default: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
  });
}

function googleRedirect(clientId: string) {
  if (Platform.OS === 'web') return AuthSession.makeRedirectUri({ path: 'oauth/google' });
  const reversed = `com.googleusercontent.apps.${clientId.replace('.apps.googleusercontent.com', '')}`;
  return `${reversed}:/oauthredirect`;
}

export class OAuthCancelled extends Error {}

export type OAuthResult = OAuthInput;

/** Disponibilité réelle du fournisseur sur cet appareil (identifiants présents, Apple sur iOS). */
export function useOAuthAvailable(provider: OAuthProvider) {
  const [apple, setApple] = useState(false);
  useEffect(() => {
    if (provider === 'apple' && Platform.OS === 'ios') AppleAuthentication.isAvailableAsync().then(setApple);
  }, [provider]);
  if (provider === 'google') return Boolean(googleClientId());
  if (provider === 'linkedin') {
    return Boolean(process.env.EXPO_PUBLIC_LINKEDIN_CLIENT_ID && process.env.EXPO_PUBLIC_LINKEDIN_REDIRECT_URI);
  }
  return apple;
}

async function google(): Promise<OAuthResult> {
  const clientId = googleClientId()!;
  const redirectUri = googleRedirect(clientId);
  if (Platform.OS === 'web') {
    // Sur le web : jeton d'identité directement (le client web Google n'échange pas de code sans secret).
    const nonce = Crypto.randomUUID();
    const request = new AuthSession.AuthRequest({
      clientId, redirectUri, scopes: ['openid', 'email', 'profile'], usePKCE: false,
      responseType: AuthSession.ResponseType.IdToken, extraParams: { nonce },
    });
    const result = await request.promptAsync(GOOGLE_DISCOVERY);
    if (result.type !== 'success' || !result.params.id_token) throw new OAuthCancelled();
    return { id_token: result.params.id_token };
  }
  const request = new AuthSession.AuthRequest({ clientId, redirectUri, scopes: ['openid', 'email', 'profile'] });
  const result = await request.promptAsync(GOOGLE_DISCOVERY);
  if (result.type !== 'success') throw new OAuthCancelled();
  const tokens = await AuthSession.exchangeCodeAsync(
    { clientId, code: result.params.code, redirectUri, extraParams: { code_verifier: request.codeVerifier ?? '' } },
    GOOGLE_DISCOVERY,
  );
  if (!tokens.idToken) throw new Error('Google n’a pas renvoyé de jeton d’identité.');
  return { id_token: tokens.idToken };
}

async function apple(): Promise<OAuthResult> {
  try {
    const credential = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL],
    });
    if (!credential.identityToken) throw new Error('Apple n’a pas renvoyé de jeton d’identité.');
    // Apple ne donne le nom qu'à la toute première autorisation : on le transmet pour créer le profil.
    return { id_token: credential.identityToken, first_name: credential.fullName?.givenName ?? '',
      last_name: credential.fullName?.familyName ?? '' };
  } catch (err) {
    if ((err as { code?: string }).code === 'ERR_REQUEST_CANCELED') throw new OAuthCancelled();
    throw err;
  }
}

async function linkedin(): Promise<OAuthResult> {
  const clientId = process.env.EXPO_PUBLIC_LINKEDIN_CLIENT_ID!;
  const redirectUri = process.env.EXPO_PUBLIC_LINKEDIN_REDIRECT_URI!;
  const request = new AuthSession.AuthRequest({ clientId, redirectUri, scopes: ['openid', 'profile', 'email'],
    usePKCE: false });
  const result = await request.promptAsync(LINKEDIN_DISCOVERY);
  if (result.type !== 'success' || !result.params.code) throw new OAuthCancelled();
  return { code: result.params.code, redirect_uri: redirectUri };
}

export function authorize(provider: OAuthProvider): Promise<OAuthResult> {
  return provider === 'google' ? google() : provider === 'apple' ? apple() : linkedin();
}
