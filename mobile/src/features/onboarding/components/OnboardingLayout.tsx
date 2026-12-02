/**
 * Onboarding wizard (prototype frontend/js/components/onboarding.js + ui.js › onboardingTop):
 * header (logo on phones, « Passer », 6-segment progress), two-tone title, scrolling body, sticky « Continuer ».
 * From 768 px (split layout next to the brand panel): header on a 600 px column, body on 560 px,
 * button bar transparent and full width of the 560 px column.
 */
import { router, type Href } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api } from '@/shared/api';
import { centred, useBareMain } from '@/shared/layout';
import { isSignedIn } from '@/shared/session';
import { store } from '@/shared/storage';
import { backgroundSync } from '@/shared/sync';
import { Button, Icon, Logo, Text, TwoToneTitle, useBreakpoint } from '@/shared/ui';

/** Wizard step order (mockups #11 → #10 → #9 → (#35) → #14 → #13 → #17). */
export const STEPS = ['/onboarding/objectif', '/onboarding/metiers', '/onboarding/cv', '/onboarding/experience', '/onboarding/preferences', '/onboarding/recap'];

export const go = (href: string) => router.push(href as Href);

/** bindOnboarding › « Continuer »: `check` returns false to stay on the step. */
export async function nextStep(step: number, check?: () => boolean | Promise<boolean>) {
  if (check && !(await check())) return;
  store.set('onboardingStep', Math.max(store.get('onboardingStep', 1), step + 1));
  if (!STEPS[step]) {
    store.set('onboardingDone', true);
    if (isSignedIn()) {
      void backgroundSync(api.post('/me/onboarding/', { skipped: false }), 'Fin de l’inscription');
    }
  }
  go(STEPS[step] || '/premier-matching');
}

function skip() {
  store.set('onboardingSkipped', true);
  if (isSignedIn()) {
    void backgroundSync(api.post('/me/onboarding/', { skipped: true }), 'Passage de l’inscription');
  }
  go('/accueil');
}

/** Bare-page column paddings (phones: the page's own px-5). */
export function useBareColumns() {
  const { md } = useBreakpoint();
  const main = useBareMain();
  return {
    md,
    /** .is-bare .screen-head / .screen > header: max(20px, (100% - 600px) / 2) */
    head: md ? centred(main, 600, 20) : 20,
    /** .is-bare .screen-scroll and .bottom-cta: max(32px, (100% - 560px) / 2) */
    body: md ? centred(main, 560, 32) : 20,
  };
}

/** .bottom-cta — phones: canvas bar, px-5 pt-3 pb max(14px, safe area); ≥ 768 px: transparent, 14 px padding. */
export function BottomBar({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const { md, body } = useBareColumns();
  return (
    <View className="shrink-0 bg-canvas" style={md ? { paddingVertical: 14, paddingHorizontal: body, backgroundColor: 'transparent' } : { paddingHorizontal: 20, paddingTop: 12, paddingBottom: Math.max(14, insets.bottom) }}>
      {children}
    </View>
  );
}

/** onboardingTop(step): logo (phones), « Passer », progress bar with the step counter. */
export function OnboardingTop({ step, total = 6 }: { step: number; total?: number }) {
  const { md, head } = useBareColumns();
  return (
    <View className="shrink-0" style={{ paddingHorizontal: head, paddingTop: md ? 32 : 8 }}>
      <View className="flex-row items-center justify-between">
        {!md && <Logo size="sm" />}
        <Pressable accessibilityRole="button" onPress={skip} className="ml-auto h-8 items-center justify-center rounded-full border border-line bg-field px-3.5">
          <Text className="font-display text-[12.5px] font-semibold">Passer</Text>
        </Pressable>
      </View>
      <View accessibilityRole="progressbar" accessibilityValue={{ min: 1, max: total, now: step }} className="mt-4 flex-row items-center gap-1.5">
        {Array.from({ length: total }, (_, i) => (
          <View key={i} className={`h-[5px] flex-1 rounded-full ${i < step ? 'bg-brand' : 'bg-line'}`} />
        ))}
        <Text className="ml-2 text-[13px] font-semibold text-muted">
          {step}/{total}
        </Text>
      </View>
    </View>
  );
}

/** onboardingScreen(): the whole step page. */
export function OnboardingLayout({
  step,
  black,
  yellow,
  subtitle,
  titleSize = 30,
  cta = 'Continuer',
  onNext,
  children,
}: {
  step: number;
  black: string;
  yellow: string;
  subtitle: string;
  titleSize?: number;
  cta?: string;
  /** Validation of the step; return false to stay. */
  onNext?: () => boolean | Promise<boolean>;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { md, body } = useBareColumns();
  const [saving, setSaving] = useState(false);
  return (
    <View className="flex-1 bg-canvas kenno-screen-enter" style={{ paddingTop: md ? 0 : insets.top }}>
      <OnboardingTop step={step} />
      <ScrollView className="flex-1" showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: body, paddingTop: md ? 24 : 0, paddingBottom: 16 }}>
        <View className="pt-5">
          <TwoToneTitle black={black} yellow={yellow} size={titleSize} />
        </View>
        <Text className="mt-2 text-[14.5px] leading-snug text-muted">{subtitle}</Text>
        {children}
      </ScrollView>
      <BottomBar>
        <Button disabled={saving} className={md ? 'px-7' : ''} right={<Icon name="arrow-right" size={20} strokeWidth={2.5} />}
          onPress={() => {
            setSaving(true);
            void nextStep(step, onNext).finally(() => setSaving(false));
          }}>
          {cta}
        </Button>
      </BottomBar>
    </View>
  );
}
