import { Pressable, View } from 'react-native';

import type { Job } from '@/shared/types';
import { useSignedIn } from '@/shared/session';
import { colors, shadows } from '@/shared/theme/tokens';
import { CompanyLogo, Icon, MatchBadge, Text } from '@/shared/ui';

import { getCachedJob } from '../cache';
import { SaveButton, SkillChips } from './JobParts';

/**
 * Home / recommendations card (mockup #7, prototype jobCard).
 * `selected` = desktop preview selection (lg:border-brand lg:ring-2 lg:ring-brand).
 */
export function JobCard({ id, job, onPress, selected = false, fill = false }: { id: string; job?: Job; onPress: () => void; selected?: boolean; fill?: boolean }) {
  const signedIn = useSignedIn();
  const j = job ?? getCachedJob(id);
  if (!j) return null;
  const c = { name: j.company, logo: (j as any).companyLogo };

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityState={{ selected }}
      onPress={onPress}
      className={`overflow-hidden rounded-[18px] border bg-white p-3.5 ${selected ? 'border-brand' : 'border-line'} ${fill ? 'flex-1' : ''}`}
      style={{
        height: signedIn ? 156 : 132,
        boxShadow: selected ? `0 0 0 2px ${colors.brand.DEFAULT}, ${shadows.card}` : shadows.card,
      }}
    >
      <View className="flex-1 flex-row gap-3">
        <CompanyLogo company={c} size={58} rounded="rounded-[14px]" />
        <View className="min-w-0 flex-1 justify-between pr-7">
          <View className="min-w-0">
            {signedIn && (
              <View className="flex-row items-center gap-1.5">
                <MatchBadge value={j.match} />
              </View>
            )}
            <Text numberOfLines={1} ellipsizeMode="tail" className="mt-1 font-display text-[16.5px] font-bold leading-[1.25]">
              {j.short || j.title}
            </Text>
            <View className="mt-1 flex-row items-center gap-x-1.5 overflow-hidden">
              <Icon name="map-pin" size={16} color={colors.muted} />
              <Text numberOfLines={1} ellipsizeMode="tail" className="shrink text-[13px] text-muted">
                {j.city}
              </Text>
              <Text className="shrink-0 text-[13px] text-muted">•</Text>
              <Icon name="briefcase-business" size={16} strokeWidth={1.9} color={colors.muted} />
              <Text numberOfLines={1} className="shrink-0 text-[13px] text-muted">
                {j.mode}
              </Text>
            </View>
            <Text numberOfLines={1} ellipsizeMode="tail" className={`mt-1 text-[14px] ${j.salary ? 'font-medium' : 'text-muted'}`}>
              {j.salary || 'Salaire non indiqué'}
            </Text>
          </View>
          <View className="mt-2 h-[28px] justify-center overflow-hidden">
            <SkillChips
              skills={(j.skills || []).slice(0, 3)}
              max={3}
              singleRow
              fallbackLabel={j.contract || 'CDI'}
              className="h-[28px] bg-field px-3"
              textClassName="text-[12.5px]"
            />
          </View>
        </View>
      </View>
      <View className="absolute right-2.5 top-2.5">
        <SaveButton id={j.id} />
      </View>
    </Pressable>
  );
}
