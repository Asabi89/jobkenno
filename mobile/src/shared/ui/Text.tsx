import { Platform, Text as RNText, type TextProps, type TextStyle } from 'react-native';

import { FAMILY } from '@/shared/theme/fonts';

import { cn } from './cn';

const has = (cls: string, token: string) => new RegExp(`(^|\\s)${token}(\\s|$)`).test(cls);

const WEIGHTS: [string, number][] = [
  ['font-normal', 400],
  ['font-medium', 500],
  ['font-semibold', 600],
  ['font-bold', 700],
  ['font-extrabold', 800],
  ['font-black', 900],
];

/** Tailwind 3 named sizes [px, line-height] (arbitrary text-[13px] sizes are parsed directly). */
const NAMED_SIZES: Record<string, [number, number]> = {
  xs: [12, 16],
  sm: [14, 20],
  base: [16, 24],
  lg: [18, 28],
  xl: [20, 28],
  '2xl': [24, 32],
  '3xl': [30, 36],
};

const LEADING: Record<string, number> = { none: 1, tight: 1.25, snug: 1.375, normal: 1.5, relaxed: 1.625, loose: 2 };
const TRACKING: Record<string, number> = { tighter: -0.05, tight: -0.025, normal: 0, wide: 0.025, wider: 0.05, widest: 0.1 };

/** Closest loaded weight, browser-style (≥ 500 rounds up first, as CSS font matching does). */
function closest(available: number[], wanted: number) {
  if (available.includes(wanted)) return wanted;
  const up = available.filter((w) => w > wanted).sort((a, b) => a - b);
  const down = available.filter((w) => w < wanted).sort((a, b) => b - a);
  return (wanted >= 500 ? (up[0] ?? down[0]) : (down[0] ?? up[0])) as number;
}

/** Font family for a class list: `font-display` → Satoshi, otherwise Inter; weight from `font-*`. */
export function fontFamilyFor(className = '') {
  let weight = 400;
  for (const [token, w] of WEIGHTS) if (has(className, token)) weight = w;
  const table = has(className, 'font-display') ? FAMILY.display : FAMILY.sans;
  const keys = Object.keys(table).map(Number);
  return table[closest(keys, weight) as keyof typeof table] as string;
}

/**
 * Text metrics as the prototype's browser computes them:
 * - line-height 1.5 by default (Tailwind preflight on <html>), named sizes bring their own line-height,
 *   `leading-*` is relative to the font size;
 * - `tracking-[…em]` is relative to the font size.
 * React Native has no relative units, so they are resolved to pixels here.
 */
export function textMetrics(className = ''): TextStyle {
  let size = 16;
  let line: number | undefined;
  const arb = className.match(/(^|\s)text-\[(\d+(?:\.\d+)?)px\]/);
  const named = className.match(/(^|\s)text-(xs|sm|base|lg|xl|2xl|3xl)(\s|$)/);
  if (arb) size = Number(arb[2]);
  else if (named) [size, line] = NAMED_SIZES[named[2]];

  const leadArb = className.match(/(^|\s)leading-\[(\d+(?:\.\d+)?)\]/);
  const leadPx = className.match(/(^|\s)leading-\[(\d+(?:\.\d+)?)px\]/);
  const leadNamed = className.match(/(^|\s)leading-(none|tight|snug|normal|relaxed|loose)(\s|$)/);
  if (leadPx) line = Number(leadPx[2]);
  else if (leadArb) line = size * Number(leadArb[2]);
  else if (leadNamed) line = size * LEADING[leadNamed[2]];
  else if (line === undefined) line = size * 1.5;

  const trackArb = className.match(/(^|\s)tracking-\[(-?\d+(?:\.\d+)?)em\]/);
  const trackNamed = className.match(/(^|\s)tracking-(tighter|tight|normal|wide|wider|widest)(\s|$)/);
  const em = trackArb ? Number(trackArb[2]) : trackNamed ? TRACKING[trackNamed[2]] : undefined;
  // Without a size class the browser uses the 16 px of <body>; React Native would use 14.
  const base = arb || named ? { lineHeight: line } : { fontSize: 16, lineHeight: line };
  return em === undefined ? base : { ...base, letterSpacing: size * em };
}

/**
 * In the browser, text inside a flex row shrinks and wraps (CSS flex-shrink: 1, kept by react-native-web for Text);
 * iOS / Android give Text flexShrink 0, so a label next to an icon or a button runs off the screen.
 * Same default as the browser, unless the classes decide (shrink-0, flex-1…).
 * includeFontPadding: Android adds space above / below the glyphs that the browser does not.
 */
const SIZING = /(^|\s)(flex-|shrink|grow|basis-)/;
const LIKE_WEB: TextStyle = { includeFontPadding: false };

/** TextInput defaults of an <input>: no Android padding or font padding, no web focus outline. */
export const inputStyle = (className = '') =>
  ({ fontFamily: fontFamilyFor(className), outlineWidth: 0, paddingVertical: 0, includeFontPadding: false, textAlignVertical: 'center' }) as TextStyle;

/**
 * Text of the app: `font-sans text-ink` by default, like the prototype's <body>.
 * Native fonts have one family per weight, so the family is picked from the `font-*` classes and
 * fontWeight is reset (a synthetic bold on top of a bold family would be wrong on Android).
 */
export function Text({ className = '', style, ...props }: TextProps & { className?: string }) {
  // Metrics and font come from the merged classes: with « text-[26px] … text-[28px] » the later size wins, as in CSS.
  const merged = cn('text-ink', className);
  // « One line, shrinking if needed » (adjustsFontSizeToFit) only exists on iOS / Android; the browser would cut the
  // label with « … » instead. On the web the text wraps, as in the prototype.
  const { numberOfLines, adjustsFontSizeToFit, minimumFontScale, ...rest } = props;
  const fit = adjustsFontSizeToFit && Platform.OS !== 'web' ? { numberOfLines, adjustsFontSizeToFit, minimumFontScale } : { numberOfLines: adjustsFontSizeToFit ? undefined : numberOfLines };
  return (
    <RNText
      className={merged}
      style={[LIKE_WEB, !SIZING.test(merged) && { flexShrink: 1 }, { fontFamily: fontFamilyFor(merged), fontWeight: 'normal', ...textMetrics(merged) }, style]}
      {...fit}
      {...rest}
    />
  );
}
