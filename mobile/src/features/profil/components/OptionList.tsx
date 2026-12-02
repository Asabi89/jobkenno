import { Pressable, View } from 'react-native';

import { colors } from '@/shared/theme/tokens';
import { Icon, Text, cn, type IconName } from '@/shared/ui';

/** « Options complémentaires » (p26, p29) : liste divisée, pastille icône grise, titre + sous-titre, chevron. */
export function OptionList({
  items,
  onPress,
}: {
  items: [IconName, string, string, string][];
  onPress: (action: string) => void;
}) {
  return (
    <View className="mt-3 rounded-[16px] border border-line bg-white">
      {items.map(([ic, t, s, a], i) => (
        <Pressable
          key={a}
          accessibilityRole="button"
          onPress={() => onPress(a)}
          className={cn('w-full flex-row items-center gap-3 px-4 py-3', i > 0 && 'border-t border-line')}
        >
          <View className="h-10 w-10 shrink-0 items-center justify-center rounded-full bg-field">
            <Icon name={ic} size={20} strokeWidth={2} />
          </View>
          <View className="min-w-0 flex-1">
            <Text className="text-[13.5px] font-semibold">{t}</Text>
            <Text className="text-[11.5px] text-muted">{s}</Text>
          </View>
          <Icon name="chevron-right" size={20} color={colors.muted} strokeWidth={2} />
        </Pressable>
      ))}
    </View>
  );
}
