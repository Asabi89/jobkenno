import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { colors } from '@/shared/theme/tokens';
import { Icon, Text, type IconName } from '@/shared/ui';

/** Round icon + title + text on a grey card (« Vous serez notifié », « Vous quittez Kenno »…). */
export function InfoCard({ icon, iconSize = 20, title, children, className = 'mt-5' }: { icon: IconName; iconSize?: number; title: string; children: ReactNode; className?: string }) {
  return (
    <View className={`flex-row items-start gap-3 rounded-[16px] bg-field p-4 ${className}`}>
      <View className="h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-soft">
        <Icon name={icon} size={iconSize} />
      </View>
      <View className="min-w-0 flex-1">
        <Text className="text-[14.5px] font-bold">{title}</Text>
        <Text className="mt-0.5 text-[12.5px] leading-snug text-muted">{children}</Text>
      </View>
    </View>
  );
}

/** Action row: round icon, title + subtitle, chevron (prototype action() / link()). */
export function ActionRow({ icon, title, sub, onPress, soft = false }: { icon: IconName; title: string; sub: string; onPress: () => void; soft?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className="mt-2.5 w-full flex-row items-center gap-3 rounded-[16px] border border-line bg-white px-3.5 py-3">
      <View className={`h-10 w-10 shrink-0 items-center justify-center rounded-full ${soft ? 'bg-brand-soft' : 'bg-field'}`}>
        <Icon name={icon} size={20} />
      </View>
      <View className="min-w-0 flex-1">
        <Text className="text-[14px] font-bold">{title}</Text>
        <Text className="text-[12px] text-muted">{sub}</Text>
      </View>
      <Icon name="chevron-right" size={20} color={colors.muted} />
    </Pressable>
  );
}
