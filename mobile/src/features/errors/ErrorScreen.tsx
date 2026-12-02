import { Image } from 'expo-image';
import { Link } from 'expo-router';
import { ScrollView, View, useWindowDimensions } from 'react-native';

import { Button, Logo, Text } from '@/shared/ui';

const screens = {
  404: {
    title: 'Page introuvable',
    description: 'La page que vous recherchez n’existe pas.',
    art: require('../../../assets/errors/404.webp'),
  },
  500: {
    title: 'Erreur interne',
    description: 'Une erreur inattendue est survenue. Veuillez réessayer.',
    art: require('../../../assets/errors/500.webp'),
  },
  session: {
    title: 'Session expirée',
    description: 'Votre session a expiré. Veuillez vous reconnecter pour continuer.',
    art: require('../../../assets/errors/session.webp'),
  },
};

export function ErrorScreen({ status, retry }: { status: keyof typeof screens; retry?: () => void }) {
  const { width } = useWindowDimensions();
  const wide = width >= 820 && status !== 'session';
  const { title, description, art } = screens[status];
  return (
    <ScrollView className="flex-1 bg-canvas" contentContainerClassName="grow items-center justify-center px-5 py-10">
      <View className="w-full max-w-[1040px] gap-8">
        <Link href="/accueil" accessibilityLabel="Kenno, accueil"><Logo size={42} /></Link>
        <View className={wide ? 'flex-row-reverse items-center gap-8' : 'items-center gap-5'}>
          <View className={wide ? 'flex-1 items-center' : 'w-full items-center'}>
            <Image source={art} contentFit="contain" accessible={false} style={{ width: '100%', maxWidth: wide ? 360 : 220, aspectRatio: 1 }} />
          </View>
          <View className={wide ? 'min-w-0 flex-1 items-start' : 'w-full max-w-[440px] items-center'}>
            {status !== 'session' && (
              <Text className={wide ? 'font-display text-[96px] font-black' : 'font-display text-[64px] font-black'}>{status}</Text>
            )}
            <Text accessibilityRole="header" className={wide ? 'font-display text-[34px] font-black' : 'text-center font-display text-[26px] font-black'}>{title}</Text>
            <Text className={wide ? 'mt-2 text-muted' : 'mt-2 text-center text-muted'}>{description}</Text>
            <View className="mt-5 w-full max-w-[360px] gap-2.5">
              {retry && <Button onPress={retry}>Réessayer</Button>}
              {status === 'session' && <Link href="/connexion" asChild><Button accessibilityRole="link">Se connecter</Button></Link>}
              <Link href="/accueil" asChild><Button variant={retry || status === 'session' ? 'outline' : 'primary'} accessibilityRole="link">Retour à l’accueil</Button></Link>
              {status === 404 && <Link href="/rechercher" asChild><Button variant="outline" accessibilityRole="link">Rechercher</Button></Link>}
            </View>
          </View>
        </View>
      </View>
    </ScrollView>
  );
}
