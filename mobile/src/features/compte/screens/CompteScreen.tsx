/**
 * Account required (prototype frontend/js/pages/p41-compte.js, no mockup): shown to signed-out visitors who open
 * a personal feature (apply, favourites, applications, profile…). Route /compte/:reason?, also reached through the
 * guard of the app shell. The illustration sits beside the actions on wide screens.
 */
import { Image } from 'expo-image';
import { router, type Href } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { asset } from '@/shared/assets';
import { useColumnPadding } from '@/shared/layout/page';
import { goToAuth } from '@/shared/session';
import { Button, Icon, TabBar, Text, TopBar, useBreakpoint, useTabBarSpace, type IconName } from '@/shared/ui';

const REASONS: Record<string, [string, string]> = {
  postuler: ['Créez votre compte pour postuler', 'Votre CV, votre lettre et vos réponses restent prêts pour les prochaines candidatures.'],
  favoris: ['Créez votre compte pour enregistrer des offres', 'Gardez vos offres préférées sous la main et retrouvez-les sur tous vos appareils.'],
  candidatures: ['Créez votre compte pour suivre vos candidatures', 'Envoyées, vues, entretiens : tout le suivi au même endroit.'],
  notifications: ['Créez votre compte pour recevoir des notifications', 'Réponses des recruteurs, nouvelles offres : on vous prévient.'],
  alertes: ['Créez votre compte pour créer des alertes', 'Une recherche enregistrée, et les nouvelles offres arrivent toutes seules.'],
  profil: ['Créez votre compte pour accéder à votre profil', 'Votre profil sert à calculer vos matchs et à postuler en un clic.'],
  match: ['Créez votre compte pour voir votre match', 'Kenno compare votre profil à chaque offre et vous explique pourquoi elle vous correspond.'],
};

const PERKS: [IconName, string][] = [
  ['sparkles', 'Votre % de match sur chaque offre, expliqué'],
  ['send', 'Postulez en quelques clics avec votre CV'],
  ['bookmark', 'Enregistrez des offres et suivez vos candidatures'],
];

/** back('/accueil') of the prototype: previous page when there is one, otherwise the offers. */
const back = () => (router.canGoBack() ? router.back() : router.replace('/accueil' as Href));

export function CompteScreen({ reason = '' }: { reason?: string }) {
  const { md, lg } = useBreakpoint();
  const insets = useSafeAreaInsets();
  const tabSpace = useTabBarSpace();
  const pad = useColumnPadding(lg ? 'app' : 'narrow');
  const [title, text] = REASONS[reason] || ['Créez votre compte Kenno', 'C’est gratuit et ça prend une minute.'];
  const tabActive = reason === 'favoris' ? 'favoris' : reason === 'candidatures' ? 'candidatures' : reason === 'profil' ? 'profil' : 'accueil';
  const headerPad = md ? Math.max(12, pad) : 12;
  const header = (
    <View style={{ paddingHorizontal: headerPad - 12 }}>
      <TopBar backTo="/accueil" />
    </View>
  );
  return (
    <View className="flex-1 bg-canvas" style={{ paddingTop: md ? 0 : insets.top }}>
      {/* Phones: fixed bar over an inner scroll; from 768 px the whole page scrolls (bar included). */}
      {!md && header}
      <ScrollView className="flex-1" showsVerticalScrollIndicator={false}>
        {md && header}
        <View className={lg ? 'flex-row items-center gap-12' : 'items-center gap-4'} style={{ paddingHorizontal: md ? pad : 20, paddingTop: lg ? 48 : md ? 24 : 8, paddingBottom: 32 + (md ? 0 : tabSpace) }}>
          <View className={lg ? 'min-w-0 flex-1 items-center' : 'w-full max-w-[320px]'}>
            <Image source={asset('assets/illu/signup.png')} contentFit="contain" accessible={false} style={{ height: lg ? 360 : 170, width: '100%' }} />
          </View>
          <View className={lg ? 'min-w-0 flex-1' : 'w-full max-w-[480px] items-center'}>
            <Text accessibilityRole="header" className={`font-display font-black leading-tight ${lg ? 'text-[34px]' : 'text-center text-[26px]'}`}>
              {title}
            </Text>
            <Text className={`mt-2 text-[15px] leading-snug text-muted ${lg ? '' : 'text-center'}`}>{text}</Text>
            <View className="mt-6 w-full max-w-[420px] gap-2.5">
              {PERKS.map(([ic, t]) => (
                <View key={t} className="flex-row items-center gap-3 rounded-[14px] bg-field px-4 py-3">
                  <View className="h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-soft">
                    <Icon name={ic} size={18} />
                  </View>
                  <Text className="min-w-0 flex-1 text-[14px]">{t}</Text>
                </View>
              ))}
            </View>
            <View className="mt-7 w-full max-w-[420px] gap-2.5">
              <Button className="h-auto min-h-[52px] px-4 py-3" textClassName="shrink text-center" onPress={() => goToAuth('inscription')}>Créer mon compte</Button>
              <Button variant="outline" className="h-auto min-h-[52px] px-4 py-3" textClassName="shrink text-center" onPress={() => goToAuth('connexion')}>
                J’ai déjà un compte
              </Button>
              <Text accessibilityRole="button" onPress={back} className="mt-1 text-center text-[14px] font-semibold text-muted">
                Continuer à explorer les offres
              </Text>
            </View>
          </View>
        </View>
      </ScrollView>
      {!md && <TabBar active={tabActive} />}
    </View>
  );
}
