/**
 * Thème clair / sombre (25/10/2026). NativeWind résout les couleurs (variables CSS de global.css) selon son
 * `colorScheme` ; ce module le pilote depuis la préférence enregistrée (Paramètres, store `settings.theme`).
 * « système » suit le réglage de l'appareil. Le défaut est « clair », comme le prototype.
 */
import { colorScheme } from 'nativewind';

import { store } from '@/shared/storage';

export type ThemePref = 'light' | 'dark' | 'system';

export const themePref = (): ThemePref => {
  const t = (store.get<{ theme?: string }>('settings', {}) || {}).theme;
  return t === 'dark' || t === 'system' ? t : 'light';
};

/** Apply a preference to NativeWind's colour scheme (also persisted separately by Paramètres). */
export function applyTheme(pref: ThemePref) {
  try {
    colorScheme.set(pref);
  } catch {
    /* NativeWind not ready yet / unsupported — the default (light) stays, Paramètres can set it later. */
  }
}

/** Call once at startup to honour the saved preference before the first screen paints. */
export function initTheme() {
  applyTheme(themePref());
}
