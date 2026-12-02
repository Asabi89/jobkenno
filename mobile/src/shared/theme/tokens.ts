/**
 * Design tokens for places where a class name cannot be used (SVG fills, native props).
 * `colors` is the LIGHT palette (same hex as the prototype) — kept static so the ~50 modules that import it keep
 * working. For theme-aware colours (icons on dark surfaces), use `useColors()` which returns the dark palette when the
 * app is in dark mode. The className colours (bg-*, text-*) flip on their own via the CSS variables in global.css.
 */
import { useColorScheme } from 'nativewind';

type Palette = {
  brand: { DEFAULT: string; strong: string; soft: string; softer: string };
  ink: string;
  muted: string;
  faint: string;
  line: string;
  field: string;
  canvas: string;
  frame: string;
  surface: string;
  success: { DEFAULT: string; soft: string };
  danger: { DEFAULT: string; soft: string };
  info: { DEFAULT: string; soft: string };
};

/** Light palette — identical to the prototype's measured tokens. */
export const colors: Palette = {
  brand: { DEFAULT: '#FECE1D', strong: '#F5B800', soft: '#FFF4CC', softer: '#FFFAE8' },
  ink: '#111111',
  muted: '#5F6778',
  faint: '#9AA1AE',
  line: '#E9EBEF',
  field: '#F2F3F4',
  canvas: '#FDFDFD',
  frame: '#F4F5F7',
  surface: '#FFFFFF',
  success: { DEFAULT: '#16A34A', soft: '#E4F7EA' },
  danger: { DEFAULT: '#E5484D', soft: '#FDECEC' },
  info: { DEFAULT: '#2F7BEA', soft: '#E8F1FE' },
};

/** Dark palette — mirrors the dark CSS variables of global.css / index.html. */
export const darkColors: Palette = {
  brand: { DEFAULT: '#FECE1D', strong: '#FACC21', soft: '#3D3414', softer: '#2A2614' },
  ink: '#EDEFF3',
  muted: '#9CA3AF',
  faint: '#6E7480',
  line: '#2A2E36',
  field: '#242830',
  canvas: '#111317',
  frame: '#181B21',
  surface: '#1E2128',
  success: { DEFAULT: '#34C770', soft: '#142C1E' },
  danger: { DEFAULT: '#F87176', soft: '#341C1E' },
  info: { DEFAULT: '#60A0FA', soft: '#17253A' },
};

/** The palette for the current theme — use for icon colours / native props that must follow the dark theme. */
export function useColors(): Palette {
  const { colorScheme } = useColorScheme();
  return colorScheme === 'dark' ? darkColors : colors;
}

/** boxShadow values of the prototype (native boxShadow, RN ≥ 0.76). */
export const shadows = {
  /** shadow-card */
  card: '0 1px 2px rgba(17,17,17,0.04), 0 4px 14px rgba(17,17,17,0.04)',
};
