import { Pressable, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { colors } from '@/shared/theme/tokens';
import { cn, Text } from '@/shared/ui';

import { toggleSaved, useSaved } from '../saved';

/** Bookmark glyph of the prototype (jobs.js › BOOKMARK): 22 px, filled when saved. */
export function Bookmark({ filled, color }: { filled: boolean; color: string }) {
  return (
    <Svg width={22} height={22} viewBox="0 0 24 24" fill={filled ? color : 'none'} stroke={color} strokeWidth={2} strokeLinejoin="round">
      <Path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z" />
    </Svg>
  );
}

/** Save toggle (prototype saveButton): 36 px, brand-strong when saved, ink otherwise. */
export function SaveButton({ id, className = '' }: { id: string; className?: string }) {
  const on = useSaved(id);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      accessibilityLabel={on ? 'Retirer des favoris' : 'Enregistrer l’offre'}
      onPress={() => toggleSaved(id)}
      className={cn('h-9 w-9 items-center justify-center', className)}
    >
      <Bookmark filled={on} color={on ? colors.brand.strong : colors.ink} />
    </Pressable>
  );
}

/** Skill chips, « +N » after `max` (prototype skillChips). */
export function SkillChips({
  skills,
  max = 4,
  className = 'h-[28px] border border-line bg-white px-3',
  textClassName = 'text-[12px]',
  singleRow = false,
  fallbackLabel,
}: {
  skills: string[];
  max?: number;
  className?: string;
  textClassName?: string;
  singleRow?: boolean;
  fallbackLabel?: string;
}) {
  const effective = skills && skills.length > 0 ? skills : fallbackLabel ? [fallbackLabel] : [];
  const shown = effective.slice(0, max);
  const more = effective.length - shown.length;
  const chip = (label: string) => (
    <View
      key={label}
      className={`shrink-0 flex-row items-center gap-1.5 rounded-full ${className}`}
      style={singleRow ? { maxWidth: 145 } : undefined}
    >
      <Text numberOfLines={1} ellipsizeMode="tail" className={`font-medium ${textClassName}`}>
        {label}
      </Text>
    </View>
  );
  return (
    <View className={cn('flex-row gap-1.5', singleRow ? 'h-[28px] flex-nowrap items-center overflow-hidden' : 'flex-wrap')}>
      {shown.map(chip)}
      {more > 0 && chip(`+${more}`)}
    </View>
  );
}
