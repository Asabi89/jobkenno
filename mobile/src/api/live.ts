/**
 * Tiny change feed for data kept in the store: writers call `changed()`, screens re-render with `useLive(read)`.
 * The snapshot is cached per version, as useSyncExternalStore requires (same pattern as features/offres/saved).
 * When the backend is connected, the same hooks will be fed by API responses instead of the store.
 */
import { useSyncExternalStore } from 'react';

export function liveSource<T>(read: () => T) {
  const listeners = new Set<() => void>();
  let version = 0;
  let cache: { version: number; value: T } | null = null;
  const subscribe = (l: () => void) => {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  };
  const snapshot = () => {
    if (!cache || cache.version !== version) cache = { version, value: read() };
    return cache.value;
  };
  return {
    changed() {
      version++;
      listeners.forEach((l) => l());
    },
    use: () => useSyncExternalStore(subscribe, snapshot, snapshot),
  };
}
