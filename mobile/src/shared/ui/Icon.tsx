import { createContext, useContext } from 'react';

import { useColors } from '@/shared/theme/tokens';

import { ICONS, type IconName } from './icons';

export const IconForeground = createContext<string | undefined>(undefined);

type Props = {
  name: IconName;
  /** Pixel size — the prototype's `h-5 w-5` is 20. */
  size?: number;
  /** The prototype's 3rd argument of icon(name, cls, strokeWidth). */
  strokeWidth?: number;
  color?: string;
  fill?: string;
};

/** Lucide icon by its prototype name, e.g. <Icon name="map-pin" size={16} />. Ink by default — follows the theme. */
export function Icon({ name, size = 20, strokeWidth = 2, color, fill = 'none' }: Props) {
  const themed = useColors();
  const foreground = useContext(IconForeground);
  const Glyph = ICONS[name];
  return <Glyph size={size} strokeWidth={strokeWidth} color={color ?? foreground ?? themed.ink} fill={fill} />;
}

export type { IconName };
