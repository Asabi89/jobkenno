/**
 * Android / web: no floating glass bar (Shell › TabBar draws the classic one). The iPhone version is
 * GlassTabBar.ios.tsx, picked by Metro on iOS — expo-glass-effect / expo-blur never load elsewhere.
 */
import type { IconName } from './Icon';

export function useGlassBarSpace() {
  return 0;
}

export function GlassTabBar(_props: { tabs: [string, string, IconName][]; active: string }) {
  return null;
}
