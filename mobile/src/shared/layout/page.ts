import { createContext, useContext } from 'react';
import { useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';

/**
 * Content column of the prototype (components.css › « Content column »), ≥ 768 px:
 * centred, max 1040 px (app) / 920 (`medium`) / 760 (`narrow`), at least 24 px of side padding.
 * Below 768 px pages keep their own px-5 (20 px).
 */
export const COLUMN = { app: 1040, medium: 920, narrow: 760 } as const;

export function useColumnPadding(width: keyof typeof COLUMN = 'app') {
  const { width: w } = useWindowDimensions();
  return w >= 768 ? Math.max(24, (w - COLUMN[width]) / 2) : 20;
}

/**
 * Width left to a « bare » page next to the brand panel (prototype .brand-panel: 42 % of the window, 620 px max),
 * from 768 px; the whole window below.
 */
export function useBareMain() {
  const { width } = useWindowDimensions();
  return width >= 768 ? width - Math.min(width * 0.42, 620) : width;
}

/** Side padding of a column of `max` px centred in `main`, at least `min` (prototype max(min, (100% - max) / 2)). */
export const centred = (main: number, max: number, min: number) => Math.max(min, (main - max) / 2);

/**
 * Pages with a background decoration (prototype `decoration` + `.has-deco`): the navbar is transparent over it
 * until the page scrolls (then white 90 %, card shadow, border).
 */
export const NavScrollContext = createContext<(scrolled: boolean) => void>(() => {});

/** onScroll handler for a page under the transparent navbar. */
export function useNavScroll() {
  const setScrolled = useContext(NavScrollContext);
  return (e: NativeSyntheticEvent<NativeScrollEvent>) => setScrolled(e.nativeEvent.contentOffset.y > 8);
}
