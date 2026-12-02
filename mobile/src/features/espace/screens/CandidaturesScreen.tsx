/** Mockup #21 — Candidatures envoyées : carte « Mes entretiens », filtres par statut (compteurs réels) + liste (prototype p21-candidatures.js). */
import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';

import { isUpcoming, useInterviews } from '@/api/interviews';
import {
  allApplications,
  cacheRealJob,
  formatAppDate,
  normalizeAppStatus,
  safeCompany,
  safeJob,
  type Application,
} from '@/features/candidature/apply';
import { candidaturesApi } from '@/features/candidatures/api';
import { normalizeJob } from '@/features/offres/api';
import { AppPage, useAppColumns } from '@/shared/layout';
import { isSignedIn } from '@/shared/session';
import { store } from '@/shared/storage';
import { colors, shadows } from '@/shared/theme/tokens';
import { CompanyLogo, Grid, Icon, StatusPill, TabBar, Text, cn, typo, type ApplicationStatus } from '@/shared/ui';

const FILTERS: [string, string, (a: Application) => boolean][] = [
  ['all', 'Toutes', () => true],
  ['progress', 'En cours', (a) => ['sent', 'in_progress', 'external_pending'].includes(a.status)],
  ['interview', 'Entretien', (a) => a.status === 'interview'],
  ['rejected', 'Refusées', (a) => a.status === 'rejected'],
];

function Row({ a }: { a: Application }) {
  const j = safeJob(a.job);
  const c = safeCompany(j);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push(`/candidatures/${a.id}` as Href)}
      className="w-full flex-1 flex-row items-center gap-3 rounded-[16px] border border-line bg-white p-3"
      style={{ boxShadow: shadows.card }}
    >
      <CompanyLogo company={c} size={48} rounded="rounded-[10px]" />
      <View className="min-w-0 flex-1">
        <Text className="text-[13.5px] font-bold leading-tight">{j.short || j.title}</Text>
        <Text className="mt-0.5 text-[12px] text-muted">{c.name}</Text>
        <Text className="text-[11.5px] text-muted">
          {a.status === 'external_pending' ? 'Redirigé le' : 'Envoyée le'} {a.sent}
        </Text>
      </View>
      <View>
        <StatusPill status={a.status as ApplicationStatus} />
      </View>
      <Icon name="chevron-right" size={20} color={colors.muted} />
    </Pressable>
  );
}

export function CandidaturesScreen() {
  const { md } = useAppColumns('app');
  const [filter, setFilter] = useState(() => store.get('appFilter', 'all'));
  const [apps, setApps] = useState<Application[]>(allApplications);
  // The effect below only runs on mount, so whether it will fetch is already known here.
  const [loading, setLoading] = useState(isSignedIn);

  useEffect(() => {
    let mounted = true;
    if (isSignedIn()) {
      candidaturesApi
        .getApplications()
        .then((realList) => {
          if (mounted) {
            (realList || []).forEach((item: any) => {
              if (item.job && typeof item.job === 'object') {
                cacheRealJob(normalizeJob(item.job));
              }
            });
            const mapped: Application[] = (realList || [])
              .filter((item: any) => item.status !== 'withdrawn')
              .map((item: any) => ({
                id: item.id,
                job: item.job?.id || '',
                status: normalizeAppStatus(item.status, item.kind),
                kind: item.kind === 'external' ? 'external' : 'internal',
                sent: formatAppDate(item),
              }));
            setApps(mapped);
            store.set('myApplications', mapped);
          }
        })
        .catch(() => {})
        .finally(() => {
          if (mounted) setLoading(false);
        });
    }
    return () => {
      mounted = false;
    };
  }, []);
  const test = (FILTERS.find((f) => f[0] === filter) ?? FILTERS[0])[2];
  const shown = apps.filter(test);
  const upcoming = useInterviews().filter(isUpcoming).length;

  return (
    <AppPage tabBar={<TabBar active="candidatures" />} phonePad={0} pb={20}>
      <View className={md ? '' : 'pt-4'}>
        <View className={md ? '' : 'px-5'}>
          <Text accessibilityRole="header" className={typo.page}>
            Candidatures envoyées
          </Text>
          <Text className="mt-1.5 text-[14px] leading-snug text-muted">Suivez où en sont vos candidatures, sans rafraîchir votre boîte mail toutes les 5 minutes.</Text>
        </View>
        <View className={md ? '' : 'px-5'}>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/entretiens' as Href)}
            className={cn('mt-4 w-full flex-row items-center gap-3 rounded-[16px] bg-brand-softer p-3.5', md && 'max-w-[520px]')}
          >
            <View className="h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-soft">
              <Icon name="calendar-days" size={20} />
            </View>
            <View className="min-w-0 flex-1">
              <Text className="text-[14px] font-bold">Mes entretiens</Text>
              <Text className="text-[12.5px] text-muted">{upcoming} à venir. Préparez-vous !</Text>
            </View>
            <Icon name="chevron-right" size={20} />
          </Pressable>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mt-4" contentContainerClassName={cn('gap-2 pb-1', !md && 'px-5')}>
          {FILTERS.map(([id, label, t]) => {
            const on = id === filter;
            return (
              <Pressable
                key={id}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                onPress={() => setFilter(store.set('appFilter', id))}
                className={cn('h-9 shrink-0 items-center justify-center rounded-full px-3.5', on ? 'border border-line bg-white' : 'bg-field')}
                style={on ? { boxShadow: shadows.card } : undefined}
              >
                <Text className={cn('text-[12.5px]', on ? 'font-bold' : 'text-muted')}>
                  {label} ({apps.filter(t).length})
                </Text>
                {on && <View className="absolute -bottom-1 h-1 w-5 self-center rounded-full bg-brand" />}
              </Pressable>
            );
          })}
        </ScrollView>
        <View className={cn('mt-3', !md && 'px-5')}>
          {shown.length ? (
            <Grid items={shown} cols={md ? 2 : 1} gap={md ? 12 : 10} render={(a) => <Row a={a} />} />
          ) : (
            <View className="items-center rounded-[18px] border border-dashed border-line p-6">
              <Text className="text-center font-display text-[15px] font-bold">Rien par ici</Text>
              <Text className="mt-1 text-center text-[13px] text-muted">Aucune candidature avec ce statut. Patience, ça va bouger.</Text>
            </View>
          )}
        </View>
      </View>
    </AppPage>
  );
}
