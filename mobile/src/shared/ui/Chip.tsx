import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { cn } from './cn';
import { Text } from './Text';
import { matchColor } from './Visuals';

/**
 * Chips of the prototype (components.css › Chips & badges).
 * .chip (grey, 30 px) · .chip-outline (white, bordered, 34 px) · .chip-active (yellow) · .chip-soft-active (light yellow).
 */
type Props = {
  children: ReactNode;
  outline?: boolean;
  active?: boolean;
  softActive?: boolean;
  left?: ReactNode;
  onPress?: () => void;
  className?: string;
  textClassName?: string;
};

export function Chip({ children, outline = false, active = false, softActive = false, left, onPress, className = '', textClassName = '' }: Props) {
  // The active states replace the base colours (combining bg-white and bg-brand would let the base win).
  const size = outline ? 'h-[34px] px-3.5' : 'h-[30px] px-3';
  const base = outline ? 'border border-line bg-white' : 'bg-field';
  const state = active ? 'border border-brand bg-brand' : softActive ? 'border border-brand bg-brand-softer' : base;
  const box = size;
  const text = `${outline ? 'text-[13px]' : 'text-[12.5px]'} ${active || softActive ? 'font-semibold' : 'font-medium'}`;
  const content = (
    <>
      {left}
      {typeof children === 'string' ? <Text className={cn(text, textClassName)}>{children}</Text> : children}
    </>
  );
  const cls = cn('flex-row items-center gap-1.5 self-start rounded-full', box, state, className);
  return onPress ? (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: active || softActive }} onPress={onPress} className={cls}>
      {content}
    </Pressable>
  ) : (
    <View className={cls}>{content}</View>
  );
}

/** .badge-match — « 86% match ». Rien ne s'affiche tant qu'aucun score réel n'est disponible (profil à compléter). */
export function MatchBadge({ value, className = '', textClassName = '' }: { value?: number; className?: string; textClassName?: string }) {
  if (typeof value !== 'number') return null;
  const { color: baseColor, soft } = matchColor(value);
  // Palier jaune : texte plus foncé/pur pour une meilleure lisibilité sur le badge « X% match ».
  const color = value >= 25 && value < 60 ? '#A16207' : baseColor;
  return (
    <View style={{ backgroundColor: soft }} className={cn('h-[22px] flex-row items-center self-start rounded-md px-2', className)}>
      <Text style={{ color }} className={cn('text-[11.5px] font-bold', textClassName)}>{value}% match</Text>
    </View>
  );
}
