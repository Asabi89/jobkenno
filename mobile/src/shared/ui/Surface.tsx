import type { ReactNode } from 'react';
import { View, type ViewProps } from 'react-native';

import { cn } from './cn';
import { Text } from './Text';

/** .card (white, bordered) / .card-soft (light yellow). */
export function Card({ soft = false, className = '', ...props }: ViewProps & { soft?: boolean; className?: string }) {
  return <View className={cn(soft ? 'rounded-card bg-brand-softer' : 'rounded-card border border-line bg-white', className)} {...props} />;
}

/** .tile / .tile-selected. */
export function Tile({ selected = false, className = '', ...props }: ViewProps & { selected?: boolean; className?: string }) {
  return (
    <View
      className={cn('rounded-tile', selected ? 'border-[1.5px] border-brand bg-brand-softer' : 'border border-line bg-white', className)}
      {...props}
    />
  );
}

/** .divider-label: label between two hairlines (the prototype draws them with ::before / ::after). */
export function DividerLabel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <View className={`flex-row items-center gap-3 ${className}`}>
      <View className="h-px flex-1 bg-line" />
      <Text className="text-[12.5px] text-muted">{children}</Text>
      <View className="h-px flex-1 bg-line" />
    </View>
  );
}
