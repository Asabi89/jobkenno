import { ScrollView, View } from 'react-native';

import { BrandPanel, PublicFooter, Text, TopNav, typo } from '@/shared/ui';

/**
 * Development screen: desktop shell components (≥ 768 px) for the parity check at 1280 px
 * (see MIGRATION.md). Not linked from the app.
 */
export default function CatalogueDesktop() {
  const avatar = require('../../assets/avatar/david.png');
  return (
    <ScrollView className="flex-1 bg-canvas">
      <TopNav path="/accueil" signedIn avatar={avatar} />
      <View className="h-4" />
      <TopNav path="/offre/n2jsoft-fullstack" signedIn avatar={avatar} />
      <View className="h-4" />
      <TopNav path="/accueil" signedIn={false} avatar={avatar} />
      <View className="mt-6 h-[640px] flex-row border-y border-line">
        <BrandPanel
          img={require('../../assets/illu/login.png')}
          title="Content de vous"
          titleAccent="revoir !"
          text="Vos offres, vos candidatures et vos matchs vous attendent."
        />
        <View className="flex-1 items-center justify-center">
          <Text className={`${typo.display} text-[40px]`}>Bon retour !</Text>
        </View>
      </View>
      <View className="mx-auto w-full max-w-[560px] px-8 pb-10">
        <PublicFooter current="/faq" />
      </View>
    </ScrollView>
  );
}
