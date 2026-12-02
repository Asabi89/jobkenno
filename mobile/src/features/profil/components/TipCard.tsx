import type { ReactNode } from 'react';
import { View } from 'react-native';

import { colors } from '@/shared/theme/tokens';
import { Button, Icon, Text, cn, type IconName } from '@/shared/ui';

/** Encart des écrans profil (p27, p28…) : pastille icône, titre + texte, bouton pilule h-8. Tons jaune pâle ou bleu info. */
export function TipCard({
  icon,
  title,
  text,
  action,
  left,
  right,
  onPress,
  className = '',
  tone = 'brand',
}: {
  icon: IconName;
  title: string;
  text: string;
  action: string;
  left?: ReactNode;
  right?: ReactNode;
  onPress: () => void;
  className?: string;
  tone?: 'brand' | 'info';
}) {
  const info = tone === 'info';
  return (
    <View
      className={cn(
        'flex-row items-center gap-3 rounded-[16px] p-3.5',
        info ? 'bg-info-soft' : 'bg-brand-softer',
        className,
      )}
    >
      <View
        className={cn(
          'h-10 w-10 shrink-0 items-center justify-center rounded-full',
          info ? 'bg-white' : 'bg-brand-soft',
        )}
      >
        <Icon name={icon} size={20} strokeWidth={2} color={info ? colors.info.DEFAULT : undefined} />
      </View>
      <View className="min-w-0 flex-1">
        <Text className="text-[13px] font-bold">{title}</Text>
        <Text className="text-[11px] leading-snug text-muted">{text}</Text>
      </View>
      <Button
        variant="pill"
        className="h-8 shrink-0 px-3"
        textClassName="text-[11.5px]"
        left={left}
        right={right}
        onPress={onPress}
      >
        {action}
      </Button>
    </View>
  );
}
