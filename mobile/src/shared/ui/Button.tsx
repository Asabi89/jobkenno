import type { ReactNode } from 'react';
import { Pressable, type PressableProps } from 'react-native';

import { cn } from './cn';
import { IconForeground } from './Icon';
import { Text } from './Text';

/**
 * Buttons of the prototype (frontend/css/components.css › Buttons).
 * .btn = inline-flex items-center justify-center gap-2 rounded-full font-display font-bold,
 * active:scale-[0.98], disabled:opacity-50.
 */
// On the yellow brand (primary / pill) the text stays dark in both themes (text-[#111]); the outline / ghost buttons
// sit on a surface, so their text-ink flips with the theme.
const VARIANTS = {
  /** .btn-primary */
  primary: { box: 'min-h-[52px] w-full bg-brand px-4 py-2', text: 'text-[17px] text-[#111111]' },
  /** .btn-outline */
  outline: { box: 'min-h-[48px] w-full border-[1.5px] border-ink bg-white px-4 py-2', text: 'text-[15px] text-ink' },
  /** .btn-pill */
  pill: { box: 'min-h-9 bg-brand px-4 py-1.5', text: 'text-[13px] text-[#111111]' },
  /** .btn-ghost (font-semibold over the .btn bold) */
  ghost: { box: 'min-h-9 border border-line bg-white px-3.5 py-1.5', text: 'text-[13px] font-semibold text-ink' },
} as const;

type Props = Omit<PressableProps, 'children'> & {
  variant?: keyof typeof VARIANTS;
  children: ReactNode;
  /** Shown before / after the label (e.g. <Icon name="arrow-right" />). */
  left?: ReactNode;
  right?: ReactNode;
  className?: string;
  textClassName?: string;
  /** Keep the label on one line, shrinking it slightly (down to 80 %) when the button is too narrow (Android fonts). */
  fit?: boolean;
};

export function Button({ variant = 'primary', children, left, right, className = '', textClassName = '', fit = false, disabled, style, ...props }: Props) {
  const v = VARIANTS[variant];
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      // max-w-full: a button sized to its label never runs past its container (Android fonts are a little wider);
      // the label then wraps instead.
      className={cn('max-w-full flex-row items-center justify-center gap-2 rounded-full', v.box, disabled && 'opacity-50', className)}
      style={(state) => [{ transform: [{ scale: state.pressed ? 0.98 : 1 }] }, typeof style === 'function' ? style(state) : style]}
      {...props}
    >
      <IconForeground.Provider value={variant === 'primary' || variant === 'pill' ? '#111111' : undefined}>
        {left}
        {typeof children === 'string' ? (
          <Text numberOfLines={fit ? 1 : undefined} adjustsFontSizeToFit={fit} minimumFontScale={0.8} className={cn('min-w-0 shrink text-center font-display font-bold', v.text, textClassName)}>
            {children}
          </Text>
        ) : (
          children
        )}
        {right}
      </IconForeground.Provider>
    </Pressable>
  );
}

/** .icon-btn (transparent, field tint while pressed) and .icon-btn-soft (field background). */
export function IconButton({ soft = false, className = '', children, ...props }: Omit<PressableProps, 'children'> & { soft?: boolean; className?: string; children: ReactNode }) {
  return (
    <Pressable
      accessibilityRole="button"
      className={cn('h-10 w-10 items-center justify-center rounded-full', soft ? 'bg-field' : 'active:bg-field', className)}
      {...props}
    >
      {children}
    </Pressable>
  );
}
