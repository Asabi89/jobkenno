/**
 * Typography classes of the prototype (frontend/css/components.css › Typography, Forms),
 * same Tailwind classes, to combine with <Text className={…}>.
 */
export const typo = {
  /** .h-display */
  display: 'font-display font-black leading-[1.05] tracking-[-0.02em]',
  /** .h-page */
  page: 'font-display text-[26px] font-bold leading-tight tracking-[-0.01em]',
  /** .h-section */
  section: 'font-display text-[17px] font-bold',
  /** .text-sub */
  sub: 'text-[13.5px] leading-snug text-muted',
  /** .label */
  label: 'mb-1.5 text-[13px] font-semibold',
  /** .link */
  link: 'font-semibold text-brand-strong',
  /** .error-text */
  error: 'mt-1 text-[12px] text-danger',
} as const;
