import { Pressable, View } from 'react-native';

import type { Job } from '@/shared/types';
import { useSignedIn } from '@/shared/session';
import { colors, shadows } from '@/shared/theme/tokens';
import { CompanyLogo, Icon, MatchBadge, Text, type IconName } from '@/shared/ui';

import { getCachedJob } from '../cache';
import { SaveButton, SkillChips } from './JobParts';

/** Work mode → icon (prototype jobs.js › MODE_ICON). */
export const MODE_ICON: Record<string, IconName> = { Télétravail: 'house', Hybride: 'building-2', Présentiel: 'building' };

function Fact({ icon, text }: { icon: IconName; text: string }) {
  return (
    <View className="flex-row items-center gap-0.5">
      <Icon name={icon} size={12} color={colors.muted} />
      <Text className="text-[10.5px] text-muted">{text}</Text>
    </View>
  );
}

/** Search result card (mockup #24, prototype searchCard). `selected` = desktop preview selection. */
export function SearchCard({ id, job, onPress, selected = false }: { id: string; job?: Job; onPress: () => void; selected?: boolean }) {
  const signedIn = useSignedIn();
  const j = job ?? getCachedJob(id);
  if (!j) return null;
  const c = { name: j.company, logo: (j as any).companyLogo };
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityState={{ selected }}
      onPress={onPress}
      className={`flex-row gap-3 rounded-[16px] border bg-white p-3 ${selected ? 'border-brand' : 'border-line'}`}
      style={{ boxShadow: selected ? `0 0 0 2px ${colors.brand.DEFAULT}, ${shadows.card}` : shadows.card }}
    >
      <CompanyLogo company={c} size={50} rounded="rounded-[10px]" />
      <View className="min-w-0 flex-1">
        <View className="flex-row items-start justify-between gap-2">
          <Text numberOfLines={1} ellipsizeMode="tail" className="min-w-0 flex-1 text-[13px] font-bold leading-tight">
            {j.short || j.title}
          </Text>
          {signedIn && <MatchBadge value={j.match} className="h-[20px] shrink-0 px-1.5" textClassName="text-[10px]" />}
        </View>
        <Text numberOfLines={1} ellipsizeMode="tail" className="mt-0.5 text-[11px] text-muted">
          {c.name}
        </Text>
        <View className="mt-1 flex-row items-center gap-x-2 overflow-hidden">
          <Fact icon="map-pin" text={j.city} />
          <Fact icon="briefcase-business" text={j.contract} />
          <Fact icon={MODE_ICON[j.mode] || 'building'} text={j.mode} />
        </View>
        <View className="mt-1.5 flex-row items-center justify-between">
          <View className="min-w-0 flex-1 overflow-hidden pr-2">
            <SkillChips skills={(j.skills || []).slice(0, 3)} max={3} singleRow fallbackLabel={j.contract || 'CDI'} className="h-[22px] bg-field px-2" textClassName="text-[10px]" />
          </View>
          <SaveButton id={j.id} className="-mr-1 shrink-0" />
        </View>
      </View>
    </Pressable>
  );
}
