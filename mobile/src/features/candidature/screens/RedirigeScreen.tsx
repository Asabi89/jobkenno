/**
 * Mockup #19 — after the external redirection, with a 3 s countdown to « Candidatures » (prototype p19-envoyee-redirection.js).
 * Wording adapted: Kenno cannot confirm an external submission, so the screen says « à finaliser » instead of « envoyée ».
 */
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Animated, Easing, View } from 'react-native';

import { asset } from '@/shared/assets';
import { AppPage, useAppColumns } from '@/shared/layout';
import { colors } from '@/shared/theme/tokens';
import { DividerLabel, Text, TopBar } from '@/shared/ui';

import { ApplyAside, go, safeCompany, safeJob } from '../apply';
import { ActionRow, InfoCard } from '../components/Parts';

const SECONDS = 1;

export function RedirigeScreen({ id }: { id: string }) {
  const { bar } = useAppColumns('narrow');
  const j = safeJob(id);
  const name = safeCompany(j).name || 'l’entreprise';
  const [left, setLeft] = useState(SECONDS);
  const [width] = useState(() => new Animated.Value(0));

  useEffect(() => {
    // Bar: 1/3 at once, then one third per second (CSS transition 1 s linear); leaving the page cancels the countdown.
    const step = (n: number) => Animated.timing(width, { toValue: n / SECONDS, duration: 1000, easing: Easing.linear, useNativeDriver: false }).start();
    step(1);
    let n = SECONDS;
    const timer = setInterval(() => {
      n -= 1;
      setLeft(n);
      step(SECONDS - n + 1);
      if (n <= 0) {
        clearInterval(timer);
        go('/candidatures', true);
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [width]);

  return (
    <AppPage aside={<ApplyAside id={id} />}
      width="narrow"
      header={
        <View style={{ paddingHorizontal: bar }}>
          <TopBar crumbs={[['Accueil', '/accueil'], ['Candidatures', '/candidatures'], ['Candidature envoyée']]} backTo="/candidatures" />
        </View>
      }
    >
      <Image source={asset('assets/illu/sent-redirect.png')} contentFit="contain" accessibilityElementsHidden className="h-[185px] w-full" />
      <Text accessibilityRole="header" className="mt-3 text-center font-display text-[24px] font-bold">
        Direction {name} !
      </Text>
      <Text className="mt-2 text-center text-[14.5px] leading-snug text-muted">Finalisez votre candidature sur leur site. On vous ramène à vos candidatures dans quelques secondes…</Text>
      <InfoCard icon="bell" title="Restez informé">
        Elle apparaît dans vos candidatures avec le statut « À finaliser ». Pensez à la mettre à jour une fois envoyée.
      </InfoCard>
      <Text className="mt-5 text-center text-[13.5px] font-semibold">Redirection en cours…</Text>
      <View className="mt-2 flex-row items-center gap-3">
        <View accessibilityRole="progressbar" className="h-2 flex-1 overflow-hidden rounded-full bg-line">
          {/* Animated.View is not wrapped by NativeWind: its look goes through style. */}
          <Animated.View style={{ height: '100%', borderRadius: 9999, backgroundColor: colors.brand.DEFAULT, width: width.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }} />
        </View>
        <Text className="w-6 text-[12px] text-muted">{left}s</Text>
      </View>
      <DividerLabel className="mt-6">Que voulez-vous faire maintenant ?</DividerLabel>
      <ActionRow icon="file-text" soft title="Voir mes candidatures" sub="Suivez l’état de toutes vos candidatures" onPress={() => go('/candidatures')} />
      <ActionRow icon="search" title="Continuer à chercher des offres" sub="Il en reste plein qui vous ressemblent" onPress={() => go('/rechercher')} />
      <View className="h-2" />
    </AppPage>
  );
}
