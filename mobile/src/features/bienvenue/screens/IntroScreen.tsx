/**
 * Welcome slides (mockup ecrana/Ecrana/the slide on welcome.png, 22/10/2026 — prototype frontend/js/pages/p01-intro.js
 * · route /bienvenue/:n): illustration, the official logo, title, text, then « Passer », 3 dots and the round arrow.
 * Swipe left / right changes slide. Leaving the slides (« Passer » or the last arrow) marks them as seen: the splash
 * goes straight to the offers next time. From 768 px: split layout, the brand panel shows the slide's illustration
 * (see AppShell › asideFor) and the page's own illustration and logo are hidden (.bare-logo).
 */
import { Image } from 'expo-image';
import { router, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { asset } from '@/shared/assets';
import { store } from '@/shared/storage';
import { Icon, Logo, Text, typo, useBreakpoint } from '@/shared/ui';

export const SLIDES = [
  { img: 'assets/illu/welcome-1.png', title: 'Trouvez l’opportunité qui vous ressemble', body: 'Des offres adaptées à vos compétences et à vos ambitions.' },
  { img: 'assets/illu/welcome-2.png', title: 'Postulez facilement', body: 'Un seul profil pour candidater en quelques clics.' },
  { img: 'assets/illu/welcome-3.png', title: 'Restez informé', body: 'Recevez des alertes sur les nouvelles offres qui vous intéressent.' },
];

export const slideIndex = (n?: string) => Math.min(Math.max(Number(n || 1) || 1, 1), SLIDES.length) - 1;

const go = (href: string, replace = false) => (replace ? router.replace(href as Href) : router.push(href as Href));

export function IntroScreen({ n }: { n?: string }) {
  const { md } = useBreakpoint();
  const insets = useSafeAreaInsets();
  const startX = useRef<number | null>(null);
  const [slide, setSlide] = useState(() => slideIndex(n));
  // Follow the route param during render rather than in an effect, which would paint the old slide first.
  const [shownParam, setShownParam] = useState(n);
  if (shownParam !== n) {
    setShownParam(n);
    if (n) setSlide(slideIndex(n));
  }

  const i = slide;
  const s = SLIDES[i];
  const last = i === SLIDES.length - 1;

  const done = (href: string) => {
    store.set('welcomeSeen', true);
    go(href);
  };

  const next = () => {
    if (last) {
      done('/inscription');
    } else {
      const nextIdx = i + 1;
      setSlide(nextIdx);
      router.setParams({ n: String(nextIdx + 1) });
    }
  };

  const prev = () => {
    if (i > 0) {
      const prevIdx = i - 1;
      setSlide(prevIdx);
      router.setParams({ n: String(prevIdx + 1) });
    }
  };

  return (
    <View
      className="flex-1 bg-canvas"
      style={{ paddingTop: md ? 0 : insets.top }}
      onTouchStart={(e) => (startX.current = e.nativeEvent.pageX)}
      onTouchEnd={(e) => {
        if (startX.current === null) return;
        const dx = e.nativeEvent.pageX - startX.current;
        startX.current = null;
        if (dx < -50) next();
        if (dx > 50) prev();
      }}
    >
      <View
        className={md ? 'w-full max-w-[520px] flex-1 justify-center self-center px-[30px] pb-10 pt-4' : 'flex-1 px-[30px] pt-4'}
        style={md ? undefined : { paddingBottom: Math.max(18, insets.bottom) }}
      >
        <View key={i} className="min-h-0 flex-1 kenno-screen-enter">
          {!md && (
            // -mx-[18px] flex-1 py-3; the illustration's white background disappears into the canvas (mix-blend-multiply).
            <View className="-mx-[18px] min-h-0 flex-1 items-center justify-center py-3" style={{ mixBlendMode: 'multiply' }}>
              <Image source={asset(s.img)} contentFit="contain" accessibilityElementsHidden className="h-full w-full max-w-[400px]" />
            </View>
          )}
          {!md && <Logo size="sm" />}
          <Text accessibilityRole="header" className={`${typo.display} mt-3 text-[32px] leading-[1.1] tracking-[-0.64px]`}>
            {s.title}
          </Text>
          <Text className="mt-2 text-[18px] leading-[1.45] text-muted">{s.body}</Text>
        </View>

        <View className="mt-7 flex-row items-center">
          <View className="flex-1 items-start">
            <Pressable accessibilityRole="button" onPress={() => done('/connexion')} className="px-1">
              <Text className="text-[15px] text-muted">Passer</Text>
            </Pressable>
          </View>
          <View accessibilityLabel={`Diapositive ${i + 1} sur ${SLIDES.length}`} className="flex-row gap-4">
            {SLIDES.map((_, k) => (
              <Pressable
                key={k}
                accessibilityRole="button"
                accessibilityLabel={`Aller à la diapositive ${k + 1}`}
                onPress={() => {
                  setSlide(k);
                  router.setParams({ n: String(k + 1) });
                }}
                className={`h-3.5 w-3.5 rounded-full transition-colors ${k === i ? 'bg-brand' : 'bg-[#E5E7EB]'}`}
              />
            ))}
          </View>
          <View className="flex-1 items-end">
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={last ? 'Créer mon compte' : 'Suivant'}
              onPress={next}
              className="h-[72px] w-[72px] items-center justify-center rounded-full bg-brand"
              style={({ pressed }) => ({ transform: [{ scale: pressed ? 0.98 : 1 }] })}
            >
              <Icon name="arrow-right" size={32} strokeWidth={2.5} />
            </Pressable>
          </View>
        </View>
      </View>
    </View>
  );
}
