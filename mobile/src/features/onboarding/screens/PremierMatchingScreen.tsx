/** Mockup #36 — Votre premier matching, fin de l'onboarding (prototype p36-premier-matching.js). */
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { jobsApi } from '@/features/offres/api';
import { MatchCard } from '@/features/offres/components/MatchCard';
import { asset } from '@/shared/assets';
import type { Job } from '@/shared/types';
import { takeReturn } from '@/shared/session';
import { store } from '@/shared/storage';
import { colors, shadows } from '@/shared/theme/tokens';
import { Button, Icon, MatchRing, Text, TopBar, cn, toast, type IconName } from '@/shared/ui';

import { BottomBar, go, useBareColumns } from '../components/OnboardingLayout';

const TABS: [string, string, IconName][] = [
  ['reco', 'Recommandées', 'sparkles'],
  ['recent', 'Plus récentes', 'clock-3'],
  ['alternance', 'Alternance', 'graduation-cap'],
  ['remote', 'Remote', 'house'],
];

function filterJobs(source: Job[], tab: string, all: boolean): Job[] {
  let filtered = [...source];
  if (tab === 'alternance') filtered = filtered.filter((j) => j.contract === 'Alternance');
  if (tab === 'remote') filtered = filtered.filter((j) => j.mode === 'Télétravail');
  if (tab === 'reco') filtered.sort((a, b) => (b.match ?? -1) - (a.match ?? -1));
  return all ? filtered : filtered.slice(0, 8);
}

// Moyenne calculée UNIQUEMENT sur les offres dont le backend a renvoyé un score réel (jamais de valeur inventée).
const average = (items: Job[]): number | null => {
  const scores = items.map((j) => j.match).filter((m): m is number => typeof m === 'number');
  return scores.length ? Math.round(scores.reduce((s, m) => s + m, 0) / scores.length) : null;
};

export function PremierMatchingScreen() {
  const insets = useSafeAreaInsets();
  const { md, head, body } = useBareColumns();
  const [tab, setTab] = useState('reco');
  const [all, setAll] = useState(false);
  const [realJobs, setRealJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let mounted = true;
    jobsApi
      .getRecommendedJobs()
      .then((res) => {
        if (mounted) setRealJobs(res);
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const shownJobs = filterJobs(realJobs, tab, all);
  const avg = average(shownJobs);
  const more = () => {
    store.set('onboardingDone', true);
    if (!all) {
      setAll(true);
      toast('Toutes les offres recommandées sont affichées.');
    } else go(takeReturn('/accueil'));
  };

  return (
    <View className="flex-1 bg-canvas" style={{ paddingTop: md ? 0 : insets.top }}>
      <View style={{ paddingHorizontal: md ? head - 12 : 0 }}>
        <TopBar
          title="Votre premier matching"
          backTo="/onboarding/recap"
          right={
            <Pressable accessibilityRole="button" onPress={() => go('/accueil')} className="px-2">
              <Text className="text-[13px] text-muted">Passer</Text>
            </Pressable>
          }
        />
      </View>
      <ScrollView className="flex-1" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: md ? body : 16, paddingTop: md ? 24 : 0, paddingBottom: 16 }}>
        <View className="pr-[110px]">
          <Text accessibilityRole="header" className="font-display text-[21px] font-bold leading-[1.15]">
            {'Voici les offres\nqui vous correspondent'}
          </Text>
          <Text className="mt-1.5 text-[11.5px] leading-snug text-muted">Choisies selon votre profil et vos préférences. Pas au hasard, juré.</Text>
          <Image source={asset('assets/illu/first-match.png')} contentFit="contain" accessibilityElementsHidden className="absolute -top-1 right-0 h-[88px] w-[104px]" />
        </View>
        <View className="mt-3 flex-row items-center gap-4 rounded-[16px] bg-brand-softer p-3.5">
          {avg !== null ? (
            <MatchRing value={avg} size={92} stroke={9} label={'de compatibilité\nmoyenne'} />
          ) : (
            <View className="h-[92px] w-[92px] items-center justify-center rounded-full bg-white px-2" style={{ boxShadow: shadows.card }}>
              <Icon name="sparkles" size={24} color={colors.brand.strong} />
              <Text className="mt-1 text-center text-[9.5px] font-semibold leading-tight text-muted">{'score à\naffiner'}</Text>
            </View>
          )}
          <View className="min-w-0 flex-1">
            <Text className="text-[14px] font-bold">Bon début !</Text>
            <Text className="mt-1 text-[11.5px] leading-snug text-muted">
              {avg !== null
                ? 'Ces offres collent à votre profil. Consultez-les, enregistrez-les ou postulez directement.'
                : 'Complétez votre profil (compétences, préférences) pour un score de compatibilité précis sur chaque offre.'}
            </Text>
            <Button
              variant="pill"
              className="mt-2.5 h-auto min-h-8 self-start px-3.5 py-1"
              textClassName="text-[11.5px]"
              right={<Icon name="arrow-right" size={14} strokeWidth={2.4} />}
              onPress={() => toast('Le % compare vos compétences, contrat, lieu et niveau aux exigences de l’offre.')}
            >
              Comment ça marche ?
            </Button>
          </View>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} className={md ? 'mt-3' : '-mx-4 mt-3'} contentContainerClassName={md ? 'gap-1' : 'gap-1 px-4'}>
          {TABS.map(([id, label, ic]) => {
            const on = id === tab;
            return (
              <Pressable
                key={id}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                onPress={() => setTab(id)}
                className={cn('h-9 shrink-0 flex-row items-center gap-1.5 rounded-full px-3', on && 'border border-line bg-white')}
                style={on ? { boxShadow: shadows.card } : undefined}
              >
                <Icon name={ic} size={14} color={on ? colors.ink : colors.muted} />
                <Text className={cn('text-[11.5px]', on ? 'font-semibold' : 'font-medium text-muted')}>{label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
        <View className="mt-3 gap-2.5">
          {loading ? (
            <View className="items-center justify-center py-8">
              <ActivityIndicator size="large" color={colors.brand.DEFAULT} />
              <Text className="mt-2 text-[13px] text-muted">Chargement des offres...</Text>
            </View>
          ) : shownJobs.length ? (
            shownJobs.map((j) => <MatchCard key={j.id} id={j.id} job={j} />)
          ) : (
            <Text className="py-8 text-center text-[13px] text-muted">Rien ici pour l’instant. Les offres arrivent, promis.</Text>
          )}
        </View>
      </ScrollView>
      <BottomBar>
        <Button
          className={cn('h-[48px]', md && 'px-7')}
          textClassName="text-[14px]"
          left={<Icon name="sparkles" size={16} strokeWidth={2.2} />}
          right={<Icon name="arrow-right" size={16} strokeWidth={2.4} />}
          onPress={more}
        >
          Voir plus d’offres recommandées
        </Button>
      </BottomBar>
    </View>
  );
}
