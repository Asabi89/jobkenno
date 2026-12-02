/**
 * Cache des données serveur (TanStack Query) : une seule instance pour l'app.
 * Pas de nouvelle tentative sur les erreurs « métier » (4xx) ; deux tentatives sur les pannes réseau / 5xx.
 */
import { QueryClient } from '@tanstack/react-query';

import { ApiError } from './client';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: (count, error) => {
        if (error instanceof ApiError && error.status >= 400 && error.status < 500) return false;
        return count < 2;
      },
    },
    mutations: { retry: false },
  },
});

/** Message lisible d'une erreur quelconque (écrans, toasts). */
export function errorMessage(error: unknown, fallback = 'Une erreur est survenue. Réessayez.'): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

/**
 * Erreurs d'un formulaire : premier message de chaque champ renvoyé par le serveur, et `form` pour le
 * message général (affiché sous le formulaire) quand aucun champ n'est en cause.
 */
export function formErrors(error: unknown): Record<string, string> {
  if (error instanceof ApiError) {
    const out: Record<string, string> = {};
    for (const [field, messages] of Object.entries(error.fields)) {
      if (Array.isArray(messages) && messages.length) out[field] = String(messages[0]);
    }
    if (!Object.keys(out).length) out.form = error.message;
    return out;
  }
  return { form: errorMessage(error) };
}
