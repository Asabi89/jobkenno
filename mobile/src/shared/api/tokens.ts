/**
 * Jetons de session (JWT) : stockage sécurisé du téléphone (Keychain / Keystore via expo-secure-store) ;
 * sur le web, localStorage (pas de stockage sécurisé disponible). Une copie en mémoire permet une lecture
 * synchrone ; `loadTokens()` est appelé une fois au démarrage, avant le premier écran.
 */
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

export type Tokens = { access: string; refresh: string };

const KEY = 'kenno.auth.v2';
let current: Tokens | null = null;
const listeners = new Set<() => void>();

const web = Platform.OS === 'web';

async function read(): Promise<string | null> {
  try {
    return web ? globalThis.localStorage.getItem(KEY) : await SecureStore.getItemAsync(KEY);
  } catch {
    return null;
  }
}

async function write(value: string | null) {
  try {
    if (web) {
      if (value === null) globalThis.localStorage.removeItem(KEY);
      else globalThis.localStorage.setItem(KEY, value);
    } else if (value === null) {
      await SecureStore.deleteItemAsync(KEY);
    } else {
      await SecureStore.setItemAsync(KEY, value);
    }
  } catch {
    /* la copie en mémoire reste valable pour cette exécution */
  }
}

export async function loadTokens(): Promise<Tokens | null> {
  const raw = await read();
  try {
    current = raw ? (JSON.parse(raw) as Tokens) : null;
  } catch {
    current = null;
  }
  listeners.forEach((l) => l());
  return current;
}

export function getTokens(): Tokens | null {
  return current;
}

let persisted = true;

/**
 * `persist: false` (« Se souvenir de moi » décoché) : la session vit en mémoire seulement et se termine à la
 * fermeture de l'app. Les renouvellements suivent le même choix.
 */
export async function setTokens(tokens: Tokens | null, persist?: boolean) {
  if (persist !== undefined) persisted = persist;
  current = tokens;
  listeners.forEach((l) => l());
  await write(tokens && persisted ? JSON.stringify(tokens) : null);
}

export function onTokensChange(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
