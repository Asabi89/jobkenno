/**
 * Saved jobs (favourites) — synchronised with Django backend /api/me/saved-jobs/
 * when signed in, with local store caching for offline support.
 */
import { useSyncExternalStore } from 'react';

import { isSignedIn, requireAccount, useSignedIn } from '@/shared/session';
import { store } from '@/shared/storage';
import { toast } from '@/shared/ui';
import { normalizeJob } from './api';
import { cacheRealJob } from './cache';
import { savedApi, type BackendSavedJob } from './savedApi';

const INITIAL_SAVED: string[] = [];
const listeners = new Set<() => void>();
let version = 0;
let backendSavedRecords: BackendSavedJob[] = [];

export const savedIds = () => store.get<string[]>('savedJobs', INITIAL_SAVED);
export const isSaved = (id: string) => isSignedIn() && savedIds().includes(id);

/** Sync saved offers from Django backend */
export async function syncSavedJobsFromBackend() {
  if (!isSignedIn()) return;
  try {
    const list = await savedApi.getSavedJobs();
    backendSavedRecords = list || [];
    const ids = backendSavedRecords
      .map((item) => {
        if (item.job && typeof item.job === 'object') {
          try {
            cacheRealJob(normalizeJob(item.job as any));
          } catch {}
          return (item.job as any)?.id;
        }
        return item.job;
      })
      .filter(Boolean);
    store.set('savedJobs', ids);
    version++;
    listeners.forEach((l) => l());
  } catch (err) {
    console.log('[saved] Backend sync skipped (offline or guest):', (err as Error)?.message);
  }
}

// Auto-sync on startup if signed in
if (typeof window !== 'undefined' || typeof globalThis !== 'undefined') {
  syncSavedJobsFromBackend();
}

/** Toggle a job in favourites. Returns the new state. */
export function toggleSaved(id: string) {
  if (!isSignedIn()) {
    requireAccount('favoris');
    return false;
  }
  const on = store.toggleInList('savedJobs', id, INITIAL_SAVED).includes(id);
  version++;
  listeners.forEach((l) => l());
  toast(on ? 'Offre enregistrée. On la garde au chaud.' : 'Offre retirée de vos favoris.', 'success');

  // Async backend sync
  if (on) {
    savedApi.saveJob(id).then((rec) => {
      backendSavedRecords.push(rec);
    }).catch((err) => {
      console.warn('[saved] Failed to save job on backend:', err);
    });
  } else {
    const existing = backendSavedRecords.find((r) => (typeof r.job === 'string' ? r.job : (r.job as any)?.id) === id);
    if (existing) {
      savedApi.deleteSavedJob(existing.id).then(() => {
        backendSavedRecords = backendSavedRecords.filter((r) => r.id !== existing.id);
      }).catch((err) => {
        console.warn('[saved] Failed to delete saved job on backend:', err);
      });
    }
  }

  return on;
}

/** Re-renders the caller when favourites change; returns isSaved(id). */
export function useSaved(id: string) {
  const signedIn = useSignedIn();
  const ids = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    cached,
  );
  return signedIn && ids.includes(id);
}

/** Same array between changes, as useSyncExternalStore requires. */
let cache: { version: number; ids: string[] } | null = null;
function cached() {
  if (!cache || cache.version !== version) cache = { version, ids: savedIds() };
  return cache.ids;
}

/** The saved offers, re-rendering the caller when the list changes (favourites page). */
export function useSavedIds() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    cached,
  );
}
