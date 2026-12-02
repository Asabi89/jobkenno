/**
 * Confirmation modal of the app (mockup ecrana/Ecrana/modal.png, « Quitter la candidature ? »), replacing the
 * browser / system confirm boxes. Measured on the mockup (1.92 px per pt): card 24 pt corners, 20 pt padding,
 * 32 pt above the 80 pt icon circle (#FEF3DA) with its 25 pt yellow badge, 22 pt title, 15 pt text on 20 pt lines,
 * 48 pt buttons 12 pt apart, same width (secondary outlined, primary yellow), backdrop ink at 65 %.
 *
 *   if (await confirm({ title: 'Quitter la candidature ?', message: 'Votre brouillon est conservé.', … })) leave();
 *
 * The host (<ConfirmHost />, mounted once in app/_layout) draws it above everything, the floating tab bar included.
 */
import { useEffect, useState } from 'react';
import { Animated, BackHandler, Platform, Pressable, View, useWindowDimensions } from 'react-native';

import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import { Text } from './Text';

export type ConfirmOptions = {
  title: string;
  /** First line, in ink. */
  message?: string;
  /** Second paragraph, muted. */
  detail?: string;
  icon?: IconName;
  /** Small round badge on the icon: « ! » (warning, default) or none. */
  badge?: 'alert' | null;
  confirmLabel?: string;
  cancelLabel?: string;
};

type Request = ConfirmOptions & { resolve: (ok: boolean) => void };
let open: ((r: Request) => void) | null = null;

/** Shows the modal; resolves true on the primary button, false on the secondary one, ✕, the backdrop or Android back. */
export function confirm(options: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    if (open) open({ ...options, resolve });
    else resolve(false);
  });
}

const native = Platform.OS !== 'web';

export function ConfirmHost() {
  const [req, setReq] = useState<Request | null>(null);
  const [anim] = useState(() => new Animated.Value(0));
  const { width } = useWindowDimensions();

  const close = (ok: boolean) => {
    if (!req) return;
    req.resolve(ok);
    Animated.timing(anim, { toValue: 0, duration: 160, useNativeDriver: native }).start(() => setReq(null));
  };

  useEffect(() => {
    open = (r) => {
      setReq(r);
      Animated.timing(anim, { toValue: 1, duration: 200, useNativeDriver: native }).start();
    };
    return () => {
      open = null;
    };
  }, [anim]);

  useEffect(() => {
    if (!req) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => (close(false), true));
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [req]);

  if (!req) return null;
  const { title, message, detail, icon = 'file-text', badge = 'alert', confirmLabel = 'Confirmer', cancelLabel = 'Annuler' } = req;
  return (
    <View accessibilityViewIsModal className="absolute inset-0 z-50 items-center justify-center" style={{ paddingHorizontal: 26 }}>
      {/* Animated.View takes no className (NativeWind does not wrap it): its look goes through style. */}
      <Animated.View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: 'rgba(17,17,17,0.65)', opacity: anim }}>
        <Pressable accessibilityLabel="Fermer" className="flex-1" onPress={() => close(false)} />
      </Animated.View>
      <Animated.View
        accessibilityRole="alert"
        style={{
          width: '100%',
          borderRadius: 24,
          backgroundColor: '#FFFFFF',
          paddingHorizontal: 20,
          paddingBottom: 20,
          paddingTop: 32,
          maxWidth: Math.min(440, width - 52),
          opacity: anim,
          transform: [{ scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.96, 1] }) }],
          boxShadow: '0 20px 50px -20px rgba(17,17,17,.35)',
        }}
      >
        <Pressable accessibilityRole="button" accessibilityLabel="Fermer" onPress={() => close(false)} className="absolute right-4 top-4 h-9 w-9 items-center justify-center">
          <Icon name="x" size={24} strokeWidth={2.2} />
        </Pressable>
        <View className="h-20 w-20 items-center justify-center self-center rounded-full" style={{ backgroundColor: '#FEF3DA' }}>
          <Icon name={icon} size={36} strokeWidth={1.8} />
          {badge === 'alert' && (
            <View className="absolute h-[25px] w-[25px] items-center justify-center rounded-full border-2 border-white bg-brand" style={{ left: 47, top: 47 }}>
              <Text className="font-display text-[14px] font-black leading-none text-[#fff]">!</Text>
            </View>
          )}
        </View>
        <Text accessibilityRole="header" className="mt-4 text-center font-display text-[22px] font-bold leading-tight">
          {title}
        </Text>
        {message ? <Text className="mt-3 px-6 text-center text-[15px] leading-[20px]">{message}</Text> : null}
        {detail ? <Text className="px-6 text-center text-[15px] leading-[20px] text-muted">{detail}</Text> : null}
        <View className="mt-6 flex-row gap-3">
          <Button variant="outline" className="h-12 flex-1 px-3" textClassName="text-[15px]" fit onPress={() => close(false)}>
            {cancelLabel}
          </Button>
          <Button className="h-12 flex-1 px-3" textClassName="text-[15px]" fit onPress={() => close(true)}>
            {confirmLabel}
          </Button>
        </View>
      </Animated.View>
    </View>
  );
}

