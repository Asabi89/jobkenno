/**
 * iPhone tab bar — Interactive Liquid Glass Tab Bar with a draggable blob indicator
 * (mockup ecrana/Ecrana/navbar (1).png, then product feedback of 22/10/2026: smaller indicator, outline icon, liquid blob).
 * - Floating capsule 75 pt high, 11 pt from the sides, 26 pt above the bottom edge (measured on the mockup).
 * - Indicator: a glass blob inside the capsule under the active tab. Tap a tab: the blob glides there (spring), then
 *   the page opens. Long-press anywhere on the bar: the blob lifts and follows the finger, stretching with the speed
 *   like a drop of water; release: it snaps to the nearest tab (spring) and opens it.
 * - iOS 26+: native Liquid Glass (expo-glass-effect); older iOS or « Reduce transparency »: frosted blur (expo-blur).
 * Android and the web keep the classic bar (GlassTabBar.tsx is empty there).
 */
import { BlurView } from 'expo-blur';
import { GlassContainer, GlassView, isGlassEffectAPIAvailable, isLiquidGlassAvailable } from 'expo-glass-effect';
import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Pressable, View, useWindowDimensions } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';

import { colors } from '@/shared/theme/tokens';

import { Icon, type IconName } from './Icon';
import { Text } from './Text';

const HEIGHT = 75;
const SIDE = 11;
/** Blob: inside the capsule, 7 pt from its top and bottom, 4 pt narrower than a tab on each side. */
const BLOB_INSET_Y = 7;
const BLOB_INSET_X = 4;
const SPRING = { damping: 16, stiffness: 190, mass: 0.7 };

/** Space the floating bar takes at the bottom of an iPhone screen (content must scroll past it). */
export function useGlassBarSpace() {
  const insets = useSafeAreaInsets();
  return HEIGHT + bottomOffset(insets.bottom) + 12;
}
/** 26 pt on a 34 pt home-indicator inset, never closer than 12 pt to the edge. */
const bottomOffset = (inset: number) => Math.max(12, inset - 8);

function useLiquidGlass() {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    AccessibilityInfo.isReduceTransparencyEnabled().then(setReduce);
    const sub = AccessibilityInfo.addEventListener('reduceTransparencyChanged', setReduce);
    return () => sub.remove();
  }, []);
  return !reduce && isLiquidGlassAvailable() && isGlassEffectAPIAvailable();
}

export function GlassTabBar({ tabs, active }: { tabs: [string, string, IconName][]; active: string }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const glass = useLiquidGlass();
  const inner = width - 2 * SIDE;
  const tabW = inner / tabs.length;
  const blobW = tabW - 2 * BLOB_INSET_X;
  const blobH = HEIGHT - 2 * BLOB_INSET_Y;
  const activeIndex = Math.max(0, tabs.findIndex(([key]) => key === active));
  /** Left of the blob (inside the capsule) when it sits on tab i. */
  const slot = (i: number) => i * tabW + BLOB_INSET_X;

  const [hover, setHover] = useState(activeIndex);
  const x = useSharedValue(slot(activeIndex));
  const start = useSharedValue(0);
  const stretch = useSharedValue(0);
  const lift = useSharedValue(0);

  const open = (i: number) => {
    setHover(i);
    if (i !== activeIndex) router.replace(`/${tabs[i][0]}` as Href);
  };
  const glide = (i: number) => {
    setHover(i);
    x.set(withSpring(slot(i), SPRING));
    // The page opens once the blob has (almost) arrived.
    if (i !== activeIndex) setTimeout(() => router.replace(`/${tabs[i][0]}` as Href), 180);
  };

  const pan = Gesture.Pan()
    .activateAfterLongPress(220)
    .onStart(() => {
      start.set(x.get());
      lift.set(withTiming(1, { duration: 140 }));
    })
    .onUpdate((e) => {
      const next = Math.min(Math.max(start.get() + e.translationX, 0), slot(tabs.length - 1));
      x.set(next);
      // Faster finger, longer drop (up to 35 %).
      stretch.set(Math.min(Math.abs(e.velocityX) / 1600, 0.35));
      const i = Math.round((next - BLOB_INSET_X) / tabW);
      scheduleOnRN(setHover, i);
    })
    .onEnd(() => {
      const i = Math.min(Math.max(Math.round((x.get() - BLOB_INSET_X) / tabW), 0), tabs.length - 1);
      x.set(withSpring(slot(i), SPRING));
      stretch.set(withSpring(0, SPRING));
      lift.set(withTiming(0, { duration: 180 }));
      scheduleOnRN(open, i);
    });

  const blobStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: x.get() }, { scaleX: 1 + stretch.get() + lift.get() * 0.06 }, { scaleY: 1 - stretch.get() * 0.35 + lift.get() * 0.06 }],
  }));
  const blob = { position: 'absolute', left: 0, top: BLOB_INSET_Y, width: blobW, height: blobH, borderRadius: blobH / 2 } as const;
  const capsule = { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: HEIGHT / 2 } as const;

  return (
    <View pointerEvents="box-none" className="absolute" style={{ left: SIDE, right: SIDE, bottom: bottomOffset(insets.bottom), height: HEIGHT }}>
      {glass ? (
        <GlassContainer spacing={6} style={capsule}>
          <GlassView style={capsule} glassEffectStyle="regular" colorScheme="light" isInteractive />
          <Animated.View style={[blob, blobStyle]}>
            <GlassView style={{ flex: 1, borderRadius: blobH / 2 }} glassEffectStyle="clear" colorScheme="light" tintColor="rgba(254,206,29,0.10)" isInteractive />
          </Animated.View>
        </GlassContainer>
      ) : (
        <>
          <View style={[capsule, { overflow: 'hidden', borderWidth: 1, borderColor: 'rgba(255,255,255,0.7)', boxShadow: '0 8px 30px -10px rgba(17,17,17,.25)' }]}>
            <BlurView intensity={60} tint="systemChromeMaterialLight" style={{ flex: 1 }} />
          </View>
          <Animated.View style={[blob, { backgroundColor: 'rgba(255,255,255,0.75)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.95)' }, blobStyle]} />
        </>
      )}
      <GestureDetector gesture={pan}>
        <View accessibilityRole="tablist" className="absolute inset-0 flex-row">
          {tabs.map(([key, label, ic], i) => {
            const on = i === hover;
            const tint = on ? colors.brand.strong : colors.muted;
            return (
              <Pressable key={key} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected: key === active }} onPress={() => glide(i)} className="flex-1 items-center justify-center gap-1">
                {/* Active tab: yellow outline icon only (no fill), label and dot in the same yellow. */}
                <Icon name={ic} size={24} strokeWidth={on ? 2.2 : 1.8} color={tint} />
                <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} className={`text-[11px] ${on ? 'font-semibold' : 'font-medium'}`} style={{ color: tint }}>
                  {label}
                </Text>
                <View className="h-1 w-1 rounded-full" style={{ backgroundColor: on ? colors.brand.strong : 'transparent' }} />
              </Pressable>
            );
          })}
        </View>
      </GestureDetector>
    </View>
  );
}
