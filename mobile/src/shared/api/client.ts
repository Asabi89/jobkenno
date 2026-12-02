/**
 * Client HTTP de l'API Kenno v2 (`/api/v1/…`).
 *
 * - Jeton d'accès ajouté automatiquement ; sur 401, un seul renouvellement (rotation du jeton de session) puis
 *   la requête est rejouée ; si le renouvellement échoue, la session est fermée (`onSessionExpired`).
 * - Erreurs au format unique du serveur : { code, detail, fields } → `ApiError`.
 * - Aucune donnée de démonstration, aucun identifiant en dur : sans session, les routes privées répondent 401.
 *
 * Adresse du serveur : EXPO_PUBLIC_API_URL (ex. http://192.168.1.20:8001), sinon l'hôte de Metro en
 * développement (téléphone sur le même Wi-Fi), sinon localhost.
 */
import Constants from 'expo-constants';
import { Platform } from 'react-native';

import { getTokens, setTokens } from './tokens';

export type FieldErrors = Record<string, string[]>;

export class ApiError extends Error {
  status: number;
  code: string;
  fields: FieldErrors;

  constructor(status: number, code: string, detail: string, fields: FieldErrors = {}) {
    super(detail);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }

  /** Premier message d'erreur d'un champ (formulaires). */
  field(name: string): string | undefined {
    return this.fields[name]?.[0];
  }
}

export type Page<T> = { count: number; next: string | number | null; previous: string | number | null; results: T[] };
export type PaginatedResponse<T> = Page<T>;

const DEV_PORT = 8001;
const DEFAULT_LAN_HOST = '192.168.1.8';

function devHost(): string | null {
  const uri =
    Constants.expoConfig?.hostUri ||
    (Constants as unknown as { manifest2?: { extra?: { expoGo?: { debuggerHost?: string } } } }).manifest2?.extra
      ?.expoGo?.debuggerHost ||
    (Constants as unknown as { manifest?: { debuggerHost?: string } }).manifest?.debuggerHost;
  if (!uri) return null;
  const host = uri.replace(/^[a-z]+:\/\//, '').split('/')[0].split(':')[0];
  return host &&
    host !== 'localhost' &&
    host !== '127.0.0.1' &&
    !host.endsWith('.exp.direct') &&
    !host.endsWith('.on.expo.app')
    ? host
    : null;
}

function isPrivateLanUrl(url: string): boolean {
  return /^http:\/\/(192\.168\.|10\.|172\.(1[6-9]|2\d|3[0-1])\.)/i.test(url);
}

let lastLoggedOrigin: string | null = null;

export function apiOrigin(): string {
  const resolve = (): string => {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location) {
      const host = window.location.hostname;
      if (host === 'localhost' || host === '127.0.0.1' || isPrivateLanUrl(`http://${host}`)) {
        return `http://${host}:${DEV_PORT}`;
      }
    }
    const host = devHost();
    const env = process.env.EXPO_PUBLIC_API_URL?.replace(/\/+$/, '').replace(/\/api(\/v1)?$/, '');
    // Si un tunnel HTTPS externe est configuré dans .env, on l'utilise en priorité
    if (env && !isPrivateLanUrl(env) && !env.includes('localhost') && !env.includes('127.0.0.1')) {
      return env;
    }
    // Sur mobile en développement, l'IP détectée par Metro/Expo est toujours la plus fiable
    if (host) return `http://${host}:${DEV_PORT}`;
    if (env) return env;
    return `http://${DEFAULT_LAN_HOST}:${DEV_PORT}`;
  };

  const origin = resolve();
  if (origin !== lastLoggedOrigin) {
    lastLoggedOrigin = origin;
    console.log('[API] Using backend origin:', origin);
  }
  return origin;
}

export const apiBase = () => `${apiOrigin()}/api/v1`;

/** Origin of Django's public pages, which may be separate from the API host. */
export const publicSiteOrigin = () => process.env.EXPO_PUBLIC_SITE_URL?.replace(/\/+$/, '') || apiOrigin();

let sessionExpired: () => void = () => {};
/** Appelé quand la session ne peut plus être renouvelée (jeton révoqué, compte suspendu…). */
export function onSessionExpired(handler: () => void) {
  sessionExpired = handler;
}

let refreshing: Promise<boolean> | null = null;

async function refresh(): Promise<boolean> {
  const tokens = getTokens();
  if (!tokens) return false;
  refreshing ??= (async () => {
    try {
      const res = await fetch(`${apiBase()}/auth/refresh/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ refresh: tokens.refresh }),
      });
      if (!res.ok) {
        await setTokens(null);
        sessionExpired();
        return false;
      }
      const data = (await res.json()) as { access: string; refresh: string };
      await setTokens({ access: data.access, refresh: data.refresh });
      return true;
    } catch {
      return false; // réseau : on garde la session, la requête échouera avec une erreur réseau
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

type Query = Record<string, string | number | boolean | null | undefined | (string | number)[]>;

export type RequestOptions = {
  query?: Query;
  body?: unknown;
  /** false : n'envoie pas le jeton (routes publiques appelées hors session). */
  auth?: boolean;
  timeoutMs?: number;
  signal?: AbortSignal;
};

function buildUrl(path: string, query?: Query) {
  const url = `${apiBase()}${path.startsWith('/') ? path : `/${path}`}`;
  if (!query) return url;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    params.append(key, Array.isArray(value) ? value.join(',') : String(value));
  }
  const qs = params.toString();
  return qs ? `${url}${url.includes('?') ? '&' : '?'}${qs}` : url;
}

async function parseError(res: Response): Promise<ApiError> {
  let data: { code?: string; detail?: string; fields?: FieldErrors } = {};
  try {
    data = await res.json();
  } catch {
    /* corps non JSON */
  }
  return new ApiError(res.status, data.code || 'error', data.detail || `Erreur du serveur (${res.status}).`,
    data.fields || {});
}

export async function request<T>(method: string, path: string, options: RequestOptions = {}): Promise<T> {
  const { query, body, auth = true, timeoutMs = 20000 } = options;
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;

  // Route privée appelée sans session : on échoue vite et clairement, sans requête réseau inutile.
  // Les appelants distinguent ce cas (code 'not_authenticated') d'une vraie erreur serveur.
  if (auth && !getTokens()) {
    throw new ApiError(401, 'not_authenticated', 'Vous devez être connecté pour effectuer cette action.');
  }

  const send = async () => {
    const url = buildUrl(path, query);
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (/^https?:\/\/[^/:]+\.loca\.lt(?::\d+)?\//i.test(url)) headers['bypass-tunnel-reminder'] = 'true';
    if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
    const tokens = auth ? getTokens() : null;
    if (tokens) headers.Authorization = `Bearer ${tokens.access}`;
    const fetchBody = body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body);

    // Upload multipart natif : `fetch` est peu fiable pour les FormData sur React Native (échoue souvent en
    // « Network request failed »). On passe par XMLHttpRequest, le chemin robuste des uploads RN : il pose
    // lui-même l'en-tête multipart (avec la frontière) et streame le fichier `{ uri }` nativement.
    if (isForm && Platform.OS !== 'web') {
      return await new Promise<Response>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open(method, url);
        xhr.timeout = timeoutMs;
        // Ne PAS fixer Content-Type : XHR ajoute « multipart/form-data; boundary=… » automatiquement.
        Object.entries(headers).forEach(([k, v]) => xhr.setRequestHeader(k, v));
        xhr.onload = () => {
          const noBody = xhr.status === 204 || xhr.status === 205;
          resolve(
            new Response(noBody ? null : xhr.responseText, {
              status: xhr.status,
              headers: { 'content-type': xhr.getResponseHeader('content-type') || '' },
            }),
          );
        };
        xhr.onerror = () => reject(new Error('Network request failed'));
        xhr.ontimeout = () => {
          const e = new Error('timeout');
          e.name = 'AbortError';
          reject(e);
        };
        options.signal?.addEventListener('abort', () => xhr.abort());
        xhr.send(fetchBody as FormData);
      });
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    options.signal?.addEventListener('abort', () => controller.abort());
    try {
      return await fetch(url, { method, headers, body: fetchBody, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
  };

  let res: Response;
  try {
    res = await send();
    if (res.status === 401 && auth && getTokens() && (await refresh())) res = await send();
  } catch (err) {
    if ((err as Error)?.name === 'AbortError') {
      throw new ApiError(0, 'timeout', 'Le serveur met trop de temps à répondre. Réessayez.');
    }
    throw new ApiError(0, 'network', 'Connexion impossible. Vérifiez votre réseau puis réessayez.');
  }
  if (!res.ok) throw await parseError(res);
  if (res.status === 204) return undefined as T;
  const type = res.headers.get('content-type') || '';
  return (type.includes('application/json') ? await res.json() : await res.text()) as T;
}

export const api = {
  get: <T>(path: string, query?: Query, options?: Omit<RequestOptions, 'query'>) =>
    request<T>('GET', path, { ...options, query }),
  post: <T>(path: string, body?: unknown, options?: RequestOptions) => request<T>('POST', path, { ...options, body }),
  put: <T>(path: string, body?: unknown, options?: RequestOptions) => request<T>('PUT', path, { ...options, body }),
  patch: <T>(path: string, body?: unknown, options?: RequestOptions) =>
    request<T>('PATCH', path, { ...options, body }),
  delete: <T = void>(path: string, options?: RequestOptions) => request<T>('DELETE', path, options),
};

export const apiClient = {
  ...api,
  upload: <T>(path: string, formData: FormData, options?: RequestOptions) =>
    request<T>('POST', path, { ...options, body: formData }),
};

/** Fichier local (expo-document-picker / expo-image-picker) → champ multipart. */
export function fileField(file: { uri: string; name: string; mimeType?: string | null; file?: Blob }) {
  if (Platform.OS === 'web' && file.file) return file.file;
  return { uri: file.uri, name: file.name, type: file.mimeType || 'application/octet-stream' } as unknown as Blob;
}
