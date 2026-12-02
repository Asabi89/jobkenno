/** Mockup #20 — Candidature envoyée, déposée dans Kenno (prototype p20-envoyee.js). Narrow column. */
import { Image } from 'expo-image';
import { View } from 'react-native';

import { shareJob } from '@/features/offres/share';
import { toggleSaved, useSaved } from '@/features/offres/saved';
import { asset } from '@/shared/assets';
import { AppPage, useAppColumns } from '@/shared/layout';
import { Button, DividerLabel, Icon, Text, TopBar } from '@/shared/ui';

import { ApplyAside, go, safeCompany, safeJob } from '../apply';
import { ActionRow, InfoCard } from '../components/Parts';

export function EnvoyeeScreen({ id }: { id: string }) {
  const { bar } = useAppColumns('narrow');
  const saved = useSaved(id);
  const j = safeJob(id);
  const c = safeCompany(j);
  const share = () => shareJob(id, j.title);

  return (
    <AppPage aside={<ApplyAside id={id} />}
      width="narrow"
      header={
        <View style={{ paddingHorizontal: bar }}>
          <TopBar crumbs={[['Accueil', '/accueil'], ['Candidatures', '/candidatures'], ['Candidature envoyée']]} backTo="/candidatures" />
        </View>
      }
    >
      <View className="items-center">
        <Image source={asset('assets/illu/sent.png')} contentFit="contain" accessibilityElementsHidden style={{ height: 175, width: (175 * 429) / 385 }} />
        <Text accessibilityRole="header" className="mt-3 text-center font-display text-[25px] font-bold">
          Candidature envoyée !
        </Text>
        <Text className="mt-2 text-center text-[14.5px] leading-snug text-muted">
          Votre candidature pour le poste de{'\n'}
          <Text className="text-[14.5px] font-bold leading-snug">{j.short || j.title}</Text>
          {'\n'}chez {c.name} est bien partie. Croisons les doigts 🤞
        </Text>
      </View>
      <InfoCard icon="bell" title="Vous serez notifié">
        Dès que {c.name} consulte votre candidature ou vous contacte, vous le saurez avant tout le monde.
      </InfoCard>
      <Button className="mt-5 h-[48px]" textClassName="text-[15px]" right={<Icon name="arrow-right" size={20} strokeWidth={2.4} />} onPress={() => go('/candidatures')}>
        Voir mes candidatures
      </Button>
      <Button variant="outline" className="mt-2.5 h-[48px]" onPress={() => go('/rechercher')}>
        Continuer à chercher des offres
      </Button>
      <DividerLabel className="mt-5">Autres actions</DividerLabel>
      <ActionRow icon="bookmark" title={saved ? 'Offre enregistrée' : 'Enregistrer l’offre'} sub="Retrouvez facilement cette offre plus tard" onPress={() => toggleSaved(id)} />
      <ActionRow icon="share-2" title="Partager l’offre" sub="Envoyer cette offre à un ami (sympa, non ?)" onPress={share} />
      <View className="h-2" />
    </AppPage>
  );
}
