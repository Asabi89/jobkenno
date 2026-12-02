import { useColorScheme } from 'nativewind';
import { useMemo } from 'react';
import { SvgXml } from 'react-native-svg';

import { brandXml, type LogoVariant } from './brand';

/** Heights of the prototype's logo('sm' | 'md' | 'lg') (frontend/js/components/ui.js). */
const SIZES = { sm: 40, md: 42, lg: 56 } as const;

type Props = {
  size?: keyof typeof SIZES | number;
  /** Bear only, without the KENNO wordmark. */
  mark?: boolean;
  variant?: LogoVariant;
};

/** Kenno logo (bear + KENNO) — same SVG as the prototype. */
export function Logo({ size = 'md', mark = false, variant = 'flat' }: Props) {
  const height = typeof size === 'number' ? size : SIZES[size];
  const { colorScheme } = useColorScheme();
  const wordColor = colorScheme === 'dark' ? '#EDEFF3' : undefined;
  const svg = useMemo(() => brandXml({ height, mark, variant, wordColor }), [height, mark, variant, wordColor]);
  return <SvgXml xml={svg.xml} width={svg.width} height={svg.height} accessibilityRole="image" accessibilityLabel="Kenno" />;
}
