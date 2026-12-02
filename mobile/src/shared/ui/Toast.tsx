import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon, type IconName } from './Icon';
import { Text } from './Text';

/**
 * Alert banner (mockup ecrana/ALERTSTYLE.png), migrated from the prototype's utils/toast.js + .toast CSS.
 * Same API: toast(message, type = 'info', title?).
 */
export type ToastType = 'success' | 'warning' | 'error' | 'info';

const TYPES: Record<ToastType, { icon: IconName; title: string; box: string; tint: string }> = {
  success: { icon: 'circle-check', title: 'C’est fait !', box: 'border-[#CDEBD6] bg-[#EBF7EF]', tint: '#22A04B' },
  warning: { icon: 'triangle-alert', title: 'Petit oubli', box: 'border-[#F6E3A8] bg-[#FFF8E6]', tint: '#F2A700' },
  error: { icon: 'circle-x', title: 'Attention', box: 'border-[#F7CDD3] bg-[#FDEEF0]', tint: '#E5343F' },
  info: { icon: 'info', title: 'Bon à savoir', box: 'border-[#D3E2FB] bg-[#EEF4FE]', tint: '#2F6FE4' },
};

type Shown = { id: number; message: string; type: ToastType; title: string };

let listener: ((t: Shown) => void) | null = null;
let seq = 0;

export function toast(message: string, type: ToastType = 'info', title = '') {
  const t = TYPES[type] ? type : 'info';
  listener?.({ id: ++seq, message, type: t, title: title || TYPES[t].title });
}

/** Mounted once at the root (app/_layout.tsx). Top of the screen; under the navbar from 768 px, 460 px wide. */
export function ToastHost() {
  const [current, setCurrent] = useState<Shown | null>(null);
  // Animated value kept in state (not a ref) so the React Compiler can read it during render.
  const [anim] = useState(() => new Animated.Value(0));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const md = width >= 768;

  const hide = () => {
    Animated.timing(anim, { toValue: 0, duration: 300, useNativeDriver: true }).start(() => setCurrent(null));
  };

  useEffect(() => {
    listener = (t) => {
      setCurrent(t);
      Animated.timing(anim, { toValue: 1, duration: 300, useNativeDriver: true }).start();
      if (timer.current) clearTimeout(timer.current);
      // Problems stay a little longer: they ask the user to do something.
      timer.current = setTimeout(hide, t.type === 'error' || t.type === 'warning' ? 5000 : 3500);
    };
    return () => {
      listener = null;
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!current) return null;
  const t = TYPES[current.type];
  return (
    <Animated.View
      accessibilityRole={current.type === 'error' || current.type === 'warning' ? 'alert' : 'summary'}
      accessibilityLiveRegion="polite"
      style={[
        { position: 'absolute', zIndex: 50, top: (md ? 84 : 12) + insets.top },
        md ? { left: '50%', width: 460, marginLeft: -230 } : { left: 16, right: 16 },
        { opacity: anim, transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [-12, 0] }) }] },
      ]}
    >
      <View className={`flex-row items-start gap-3.5 rounded-[16px] border px-4 py-3.5 ${t.box}`} style={{ boxShadow: '0 10px 30px -12px rgba(17,17,17,.25)' }}>
        <View className="mt-0.5">
          <Icon name={t.icon} size={28} strokeWidth={1.8} color={t.tint} />
        </View>
        <View className="min-w-0 flex-1">
          <Text className="text-[14.5px] font-bold leading-snug">{current.title}</Text>
          <Text className="mt-0.5 text-[13.5px] leading-snug text-muted">{current.message}</Text>
        </View>
        <Pressable onPress={hide} accessibilityRole="button" accessibilityLabel="Fermer l’alerte" className="-mr-1 h-8 w-8 items-center justify-center rounded-full active:bg-black/5">
          <Icon name="x" size={20} strokeWidth={2.4} />
        </Pressable>
      </View>
    </Animated.View>
  );
}
