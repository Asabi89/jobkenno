/**
 * Mockup #18 — Vous allez être redirigé, offer applied for on the company's site (prototype p18-redirection.js).
 * Demo data has no real external URL: the redirection is simulated and logged as « à finaliser »
 * (never as « envoyée », since Kenno cannot confirm it).
 */
import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, View } from 'react-native';

import { jobsApi } from '@/features/offres/api';
import type { Job } from '@/shared/types';
import { AppPage, ctaButton, useAppColumns } from '@/shared/layout';
import { backgroundSync } from '@/shared/sync';
import { colors } from '@/shared/theme/tokens';
import { Button, CompanyLogo, Icon, Logo, Text, TopBar } from '@/shared/ui';

import { ApplyAside, cacheRealJob, go, recordApplication, safeCompany, safeJob } from '../apply';
import { InfoCard } from '../components/Parts';

export function RedirectionScreen({ id }: { id: string }) {
  const { md, bar } = useAppColumns('narrow');
  const [loadedJob, setLoadedJob] = useState<Job | null>(null);
  const baseJob = safeJob(id);
  const j = loadedJob?.id === id ? loadedJob : baseJob;
  const c = safeCompany(j);

  useEffect(() => {
    let cancelled = false;
    jobsApi
      .getJobDetail(id)
      .then((res) => {
        if (!cancelled && res?.job) {
          cacheRealJob(res.job);
          setLoadedJob(res.job);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [id]);

  const cancel = () => (router.canGoBack() ? router.back() : router.replace(`/offre/${id}` as Href));
  const proceed = async () => {
    let targetUrl = (j as any).application_url || (j as any).apply_url || (j as any).url || (j as any).link;
    if (!targetUrl) {
      try {
        const res = await jobsApi.getJobDetail(id);
        if (res?.job) {
          targetUrl = (res.job as any).application_url || (res.detail as any)?.apply_url;
        }
      } catch {}
    }
    if (targetUrl && (targetUrl.startsWith('http://') || targetUrl.startsWith('https://'))) {
      if (typeof window !== 'undefined' && typeof window.open === 'function') {
        window.open(targetUrl, '_blank', 'noopener,noreferrer');
      } else {
        Linking.openURL(targetUrl).catch(() => {});
      }
    }
    // Enregistrer la candidature externe en tâche de fond sans bloquer l'ouverture du site
    void backgroundSync(recordApplication(id, 'external_pending'), 'Candidature externe');
    go(`/postuler/${id}/redirige`, true);
  };

  return (
    <AppPage aside={<ApplyAside id={id} />}
      width="narrow"
      header={
        <View style={{ paddingHorizontal: bar }}>
          <TopBar crumbs={[['Accueil', '/accueil'], ['Offres', '/rechercher'], [j.short || j.title, `/offre/${id}`], ['Postuler sur le site']]} backTo={`/offre/${id}`} />
        </View>
      }
      bottom={
        <>
          <Button className={ctaButton(md)} left={<Icon name="external-link" size={20} strokeWidth={2.2} />} onPress={proceed}>
            Continuer vers le site externe
          </Button>
          <Button variant="outline" className={ctaButton(md, false)} onPress={cancel}>
            Annuler
          </Button>
        </>
      }
    >
      <View className="h-[150px] w-full flex-row items-center justify-center gap-4 rounded-[24px] bg-brand-softer" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <View className="h-[72px] w-[72px] items-center justify-center rounded-[18px] bg-white">
          <Logo mark size={46} />
        </View>
        <Icon name="arrow-right" size={28} />
        <CompanyLogo key={id} company={c} size={72} rounded="rounded-[18px]" fallback={<Icon name="briefcase-business" size={34} />} />
      </View>
      <Text accessibilityRole="header" className="mt-3 text-center font-display text-[26px] font-bold">
        Vous allez être redirigé
      </Text>
      <Text className="mt-2 text-center text-[15px] leading-snug text-muted">Cette offre se postule sur le site de l’entreprise. On vous ouvre la porte.</Text>
      <View className="mt-5 flex-row items-center gap-3 rounded-[16px] bg-field p-3.5">
        <CompanyLogo company={c} size={54} rounded="rounded-[12px]" />
        <View className="min-w-0 flex-1">
          <Text className="text-[14.5px] font-bold leading-tight">{j.short || j.title}</Text>
          <Text className="text-[12.5px] text-muted">{c.name}</Text>
          <View className="mt-0.5 flex-row items-center gap-1.5">
            <Icon name="map-pin" size={14} color={colors.muted} />
            <Text className="text-[12px] text-muted">{j.city} •</Text>
            <Icon name="briefcase-business" size={14} color={colors.muted} />
            <Text className="text-[12px] text-muted">{j.contract}</Text>
          </View>
        </View>
      </View>
      <InfoCard icon="globe" iconSize={24} title="Vous quittez Kenno" className="mt-3">
        Vous allez être redirigé vers le site de {c.name} pour finaliser votre candidature. Kenno vous attend ici, sans rancune.
      </InfoCard>
    </AppPage>
  );
}
