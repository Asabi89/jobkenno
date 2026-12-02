/**
 * Enregistrement « en arrière-plan » qui ne masque PAS l'échec.
 *
 * Remplace le motif `promise.catch(() => {})` (échec silencieux) partout où l'app écrit au backend sans vouloir
 * bloquer l'utilisateur : on journalise et on prévient par un toast quand la sauvegarde échoue, pour qu'une donnée
 * ne soit jamais perdue en silence. L'appel reste non bloquant (on n'attend pas le résultat au call-site).
 *
 * Cas « pas de session » (`not_authenticated`) : ignoré silencieusement — l'action sera refaite une fois connecté,
 * et l'écran concerné est déjà censé être derrière une session.
 */
import { ApiError } from '@/shared/api';
import { toast } from '@/shared/ui';

export async function backgroundSync<T>(promise: Promise<T>, label = 'Enregistrement'): Promise<T | undefined> {
  try {
    return await promise;
  } catch (err) {
    if (err instanceof ApiError && err.code === 'not_authenticated') return undefined;
    const detail = err instanceof ApiError ? err.message : 'connexion indisponible';
    if (typeof __DEV__ !== 'undefined' && __DEV__) console.warn(`[sync] ${label} : échec —`, detail);
    toast(`${label} non enregistré. Réessayez.`, 'warning');
    return undefined;
  }
}
