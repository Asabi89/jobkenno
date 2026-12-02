/**
 * Cookie banner (mockup ecrana/Ecrana/cookies banner.png — prototype frontend/js/components/consent.js): bottom sheet
 * over every page (but the splash and the privacy policy) until the visitor has chosen — phones: full-width sheet with
 * a handle; from 768 px: card centred at the bottom. « Tout accepter » or « Personnaliser » (essentials always on,
 * audience measurement optional). The choice is kept in the store (`cookieConsent`), as in the prototype.
 * Mounted once in app/_layout (like ConfirmHost).
 */
import { Image } from 'expo-image';
import { router, usePathname } from 'expo-router';
import { useState } from 'react';
import { Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { asset } from '@/shared/assets';
import { store } from '@/shared/storage';
import { Icon, Text, Toggle, useBreakpoint } from '@/shared/ui';

export type CookieConsent = { essential: true; analytics: boolean; date: string };

const HIDDEN_ON = ['/splash', '/confidentialite'];

/** Yellow brush stroke under « On » (as drawn on the mockup). */
function Stroke() {
  return (
    <View pointerEvents="none" className="absolute -bottom-2 left-0 h-2.5 w-full">
      <Svg width="100%" height="100%" viewBox="0 0 60 10" preserveAspectRatio="none">
        <Path d="M2 6.5C14 3.5 34 2.5 58 4.5" fill="none" stroke="#FECE1D" strokeWidth={3.2} strokeLinecap="round" />
      </Svg>
    </View>
  );
}

function SheetButton({ label, primary, big, onPress }: { label: string; primary?: boolean; big?: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className={`flex-1 items-center justify-center rounded-full ${big ? 'h-[50px]' : 'h-[44px]'} ${primary ? 'bg-brand' : 'border border-line bg-white'}`}
      style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.98 : 1 }] })}
    >
      <Text className={`${big ? 'text-[15px]' : 'text-[14px]'} font-semibold`}>{label}</Text>
    </Pressable>
  );
}

export function CookieBanner() {
  const path = usePathname();
  const { width } = useWindowDimensions();
  const { md } = useBreakpoint();
  const insets = useSafeAreaInsets();
  const [chosen, setChosen] = useState(() => !!store.get<CookieConsent | null>('cookieConsent', null));
  const [custom, setCustom] = useState(false);
  const [analytics, setAnalytics] = useState(false);

  if (chosen || HIDDEN_ON.includes(path)) return null;

  const close = (a: boolean) => {
    store.set<CookieConsent>('cookieConsent', { essential: true, analytics: a, date: new Date().toISOString().slice(0, 10) });
    setChosen(true);
  };
  const bear = width >= 400 ? 148 : 138;

  const row = (title: string, text: string, control: React.ReactNode) => (
    <View className="flex-row items-center gap-3 rounded-[14px] border border-line bg-white px-3.5 py-3">
      <View className="min-w-0 flex-1">
        <Text className="text-[14px] font-bold">{title}</Text>
        <Text className="text-[12px] leading-snug text-muted">{text}</Text>
      </View>
      {control}
    </View>
  );

  return (
    <View className="absolute inset-0 z-[70] items-center justify-end" style={md ? { paddingBottom: 24 } : undefined}>
      <View className="absolute inset-0 bg-ink/45" accessibilityElementsHidden />
      <View
        accessibilityViewIsModal
        accessibilityLabel={custom ? 'Vos choix' : 'On utilise des cookies'}
        className={`w-full bg-white px-5 pt-2.5 ${md ? 'max-w-[560px] rounded-[28px] pb-6' : 'rounded-t-[28px]'}`}
        style={[{ boxShadow: '0 -10px 40px -20px rgba(17,17,17,0.4)' }, md ? null : { paddingBottom: Math.max(28, insets.bottom) }]}
      >
        <View className="h-1 w-9 self-center rounded-full bg-[#D9DBE0]" />
        <View className="mt-3">
          {custom ? (
            <>
              <Text accessibilityRole="header" className="font-display text-[20px] font-bold">
                Vos choix
              </Text>
              <Text className="mt-1 text-[13.5px] leading-snug text-muted">Les cookies essentiels font tourner l’app ; les autres sont facultatifs.</Text>
              <View className="mt-4 gap-2.5">
                {row('Essentiels', 'Session, sécurité, préférences d’affichage. Toujours actifs.', <Text className="text-[12px] font-semibold text-success">Toujours</Text>)}
                {row('Mesure d’audience', 'Statistiques anonymes pour améliorer Kenno.', <Toggle on={analytics} onChange={setAnalytics} label="Mesure d’audience" />)}
              </View>
              <View className="mt-6 flex-row gap-3">
                <SheetButton big label="Retour" onPress={() => setCustom(false)} />
                <SheetButton big primary label="Enregistrer" onPress={() => close(analytics)} />
              </View>
            </>
          ) : (
            <>
              <View>
                <Image
                  source={asset('assets/illu/cookie-bear.png')}
                  contentFit="contain"
                  accessibilityElementsHidden
                  style={{ position: 'absolute', right: -12, top: 8, width: bear, height: (bear * 321) / 285 }}
                />
                <Image source={asset('assets/illu/cookie.png')} contentFit="contain" accessibilityElementsHidden style={{ height: 52, width: (52 * 136) / 114 }} />
                <Text accessibilityRole="header" className="mt-3 font-display text-[20px] font-bold leading-tight">
                  <Text className="font-display text-[20px] font-bold leading-tight">On</Text> utilise des cookies
                </Text>
                {/* The stroke sits under « On »: an overlay sized like the word (the text above stays one run for screen readers). */}
                <View pointerEvents="none" className="absolute left-0" style={{ top: 52 + 12, width: 26, height: 25 }}>
                  <Stroke />
                </View>
                <Text className="mt-2 max-w-[62%] text-[11.5px] leading-[1.5] text-muted">
                  Ils nous aident à améliorer votre expérience, à personnaliser le contenu et à analyser l’utilisation de l’application.
                </Text>
                <Pressable accessibilityRole="link" onPress={() => router.push('/confidentialite')} className="mt-3 flex-row items-center gap-2 self-start">
                  {/* underline-offset-4: a 1 px line under the text box rather than the font underline. */}
                  <View className="-mb-px border-b border-ink">
                    <Text className="text-[12.5px] font-semibold">En savoir plus</Text>
                  </View>
                  <Icon name="arrow-right" size={16} strokeWidth={2.2} />
                </Pressable>
              </View>
              <View className="mt-6 flex-row gap-3">
                <SheetButton label="Personnaliser" onPress={() => setCustom(true)} />
                <SheetButton primary label="Tout accepter" onPress={() => close(true)} />
              </View>
            </>
          )}
        </View>
      </View>
    </View>
  );
}
