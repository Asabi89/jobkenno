import { extendTailwindMerge } from 'tailwind-merge';

/**
 * In the prototype's CSS a text size never removes a line-height class (« h-page text-[28px] » keeps leading-tight);
 * tailwind-merge assumes the opposite by default, so that conflict is switched off.
 * Named sizes (text-sm…) still bring their own line-height: Text's metrics handle it.
 */
const twMerge = extendTailwindMerge({ override: { conflictingClassGroups: { 'font-size': [] } } });

/**
 * Joins class lists, the later ones winning on conflicts (`cn('h-9 px-4', 'h-11')` → 'px-4 h-11').
 * In the prototype a page's classes always win over a component's base classes (CSS order);
 * NativeWind keeps both, so shared components merge with this before rendering.
 */
export const cn = (...classes: (string | false | null | undefined)[]) => twMerge(classes.filter(Boolean).join(' '));
