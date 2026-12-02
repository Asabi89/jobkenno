import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import type { Job } from '@/shared/types';
import { colors, shadows } from '@/shared/theme/tokens';
import { Button, CompanyLogo, Icon, matchColor, Text } from '@/shared/ui';

import { getCachedJob } from '../cache';
import { SaveButton, SkillChips } from './JobParts';

/** Match card of the first matching (mockup #36, prototype jobs.js › matchCard): facts, score, « Pourquoi cette offre ? ». */
export function MatchCard({ id, job }: { id: string; job?: Job }) {
  const [why, setWhy] = useState(false);
  const j = job ?? getCachedJob(id);
  if (!j) return null;
  const cj = j as any;
  const c = { name: j.company, logo: cj.companyLogo, sector: cj.companySector || 'Entreprise', size: cj.companySize || j.city };
  const salary = j.salary && j.salary.includes(' - ') ? j.salary.split(' - ') : null;
  const salaryText = salary
    ? `${salary[0]} -\n${salary[1]}`
    : j.salary && j.salary !== 'Salaire non indiqué' ? j.salary : 'Non indiqué';
  const reasons: string[] = (cj.why || [
    j.skills?.length ? `${j.skills.slice(0, 2).join(' et ')} figurent dans vos compétences` : 'Offre adaptée à votre profil',
    `Le contrat (${j.contract}) correspond à vos préférences`,
    `Mode ${j.mode.toLowerCase()} compatible avec vos critères`,
  ]).slice(0, 3);
  return (
    <View className="rounded-[16px] border border-line bg-white p-3" style={{ boxShadow: shadows.card }}>
      <View className="flex-row gap-2.5">
        <CompanyLogo company={c} size={44} rounded="rounded-[10px]" />
        <View className="min-w-0 flex-1">
          <Text numberOfLines={1} ellipsizeMode="tail" className="text-[13.5px] font-bold leading-tight">
            {j.short || j.title}
          </Text>
          <Text numberOfLines={1} className="mt-0.5 text-[10.5px] text-muted">
            {c.name} · {c.sector} · {c.size}
          </Text>
          {/* grid-cols-[1.1fr_0.8fr_1fr] gap-1.5 */}
          <View className="mt-2 flex-row gap-1.5">
            <View className="flex-row items-start gap-1 overflow-hidden" style={{ flex: 1.1 }}>
              <Icon name="map-pin" size={14} />
              <Text numberOfLines={2} className="flex-1 text-[10.5px]">
                {j.city}
                {'\n'}
                <Text className="text-[10.5px] text-muted">{j.mode}</Text>
              </Text>
            </View>
            <View className="flex-row items-center gap-1 self-start" style={{ flex: 0.8 }}>
              <Icon name="briefcase-business" size={14} />
              <Text numberOfLines={1} className="text-[10.5px]">{j.contract}</Text>
            </View>
            <View className="flex-row items-start gap-1 overflow-hidden" style={{ flex: 1 }}>
              <Icon name="coins" size={14} />
              <Text numberOfLines={2} className="flex-1 text-[10.5px]">{salaryText}</Text>
            </View>
          </View>
        </View>
        {typeof j.match === 'number' ? (
          <View style={{ backgroundColor: matchColor(j.match).soft }} className="h-[46px] w-[50px] shrink-0 items-center justify-center rounded-[10px]">
            <Text style={{ color: matchColor(j.match).color }} className="font-display text-[15px] font-black">{j.match}%</Text>
            <Text className="text-[9px] text-muted">Match</Text>
          </View>
        ) : (
          <View className="h-[46px] w-[50px] shrink-0 items-center justify-center rounded-[10px] bg-field">
            <Icon name="lock-keyhole" size={16} color={colors.muted} />
            <Text className="text-[9px] text-muted">Match</Text>
          </View>
        )}
      </View>
      <View className="mt-2.5">
        <SkillChips skills={j.skills} max={4} singleRow fallbackLabel={j.contract || 'CDI'} className="h-[24px] border border-line bg-white px-2.5" textClassName="text-[10.5px]" />
      </View>
      <View className="mt-2.5 flex-row items-center gap-2">
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: why }}
          onPress={() => setWhy(!why)}
          className="h-8 flex-1 flex-row items-center gap-1.5 rounded-[8px] bg-brand-softer px-2.5"
        >
          <Icon name="sparkles" size={14} strokeWidth={2.2} color={colors.brand.strong} />
          <Text className="flex-1 text-[11px] font-semibold">Pourquoi cette offre ?</Text>
          <Icon name="chevron-down" size={14} strokeWidth={2.2} />
        </Pressable>
        {/* The prototype asks for h-8 w-8 but its CSS lets the base h-9 w-9 win: the button really is 36 px. */}
        <SaveButton id={j.id} />
        <Button variant="pill" className="h-8 px-3" textClassName="text-[11.5px]" right={<Icon name="arrow-right" size={14} strokeWidth={2.4} />} onPress={() => router.push(`/offre/${j.id}` as Href)}>
          Voir l’offre
        </Button>
      </View>
      {why && (
        <View className="mt-2 rounded-[10px] bg-field p-2.5">
          {reasons.map((w) => (
            <View key={w} className="flex-row gap-1.5">
              <View className="mt-px">
                <Icon name="circle-check" size={14} strokeWidth={2.4} color={colors.success.DEFAULT} />
              </View>
              <Text className="flex-1 text-[11.5px] leading-snug">{w}</Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}
