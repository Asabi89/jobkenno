/**
 * Splash screen (mockup ecrana/Ecrana/splashscreen.png — prototype frontend/js/pages/p00-splash.js · route /splash):
 * the official logo in the middle, a loading bar under it, soft yellow blobs in three corners. Shown once per app
 * launch when the app is opened at its root address (app/index.tsx; deep links open directly), right after the
 * native splash (same logo on white). Then: first visit → the 3 welcome slides; afterwards → the offers.
 * Blob outlines traced from the mockup (853 × 1844 px); each one is sized against the window height so the shapes
 * keep their proportions on any screen.
 */
import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Animated, Easing, View, useWindowDimensions } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { store } from '@/shared/storage';
import { Logo } from '@/shared/ui';
import { brandXml } from '@/shared/ui/brand';

const MOCKUP_H = 1844;
const BLOBS = {
  tl: { vb: '0 0 430 376', d: 'M0,0 L426,0 L423,12 L419,24 L415,36 L410,48 L405,60 L399,72 L392,84 L384,96 L376,108 L366,120 L355,132 L344,144 L331,156 L316,168 L300,180 L282,192 L262,204 L240,216 L218,228 L196,240 L176,252 L158,264 L141,276 L125,288 L110,300 L95,312 L79,324 L64,336 L46,348 L27,360 L4,372 L0,372 Z' },
  r: { vb: '0 0 106 380', d: 'M106,4 L99,4 L82,16 L67,28 L54,40 L43,52 L32,64 L24,76 L16,88 L11,100 L6,112 L3,124 L1,136 L0,148 L2,160 L4,172 L8,184 L13,196 L19,208 L26,220 L35,232 L43,244 L52,256 L59,268 L66,280 L72,292 L77,304 L81,316 L85,328 L88,340 L93,352 L97,364 L103,376 L106,376 Z' },
  b: { vb: '0 0 732 340', d: 'M0,340 L0,4 L12,6 L24,8 L36,11 L48,14 L60,19 L72,23 L84,29 L96,35 L108,42 L120,50 L132,59 L144,69 L156,80 L168,93 L180,108 L192,123 L204,139 L216,155 L228,170 L240,182 L252,193 L264,202 L276,209 L288,215 L300,221 L312,225 L324,228 L336,230 L348,232 L360,232 L372,232 L384,231 L396,230 L408,228 L420,225 L432,223 L444,221 L456,218 L468,216 L480,214 L492,213 L504,213 L516,213 L528,213 L540,214 L552,216 L564,219 L576,222 L588,225 L600,230 L612,235 L624,241 L636,247 L648,255 L660,264 L672,274 L684,284 L696,296 L708,310 L720,326 L732,340 Z' },
};
const DURATION = 1600;
/** Width / height of the full logo, to size it by width (w-[84%] max-w-[360px], height auto). */
const LOGO_RATIO = (() => {
  const s = brandXml({ height: 84 });
  return s.width / s.height;
})();

/** Set once the splash has run in this app launch (the prototype's sessionStorage « kenno.splash »). */
let shown = false;
export const splashShown = () => shown;

function Blob({ blob, place, vh }: { blob: { vb: string; d: string }; place: object; vh: number }) {
  const [, , w, h] = blob.vb.split(' ').map(Number);
  const height = (h / MOCKUP_H) * vh;
  return (
    <View pointerEvents="none" style={[{ position: 'absolute', height, width: (height * w) / h }, place]}>
      <Svg width="100%" height="100%" viewBox={blob.vb}>
        <Path d={blob.d} fill="#FDEEBD" stroke="#FDEEBD" strokeWidth={6} strokeLinejoin="round" />
      </Svg>
    </View>
  );
}

export function SplashScreen() {
  const { width, height } = useWindowDimensions();
  const [progress] = useState(() => new Animated.Value(0));
  const logoW = Math.min(width * 0.84, 360);
  const barW = Math.min(width * 0.48, 200);

  useEffect(() => {
    shown = true;
    Animated.timing(progress, { toValue: 1, duration: DURATION, easing: Easing.out(Easing.ease), useNativeDriver: false }).start();
    // First visit: the 3 welcome slides, then sign-up or login. Afterwards: straight to the offers.
    const next = store.get('welcomeSeen', false) ? '/accueil' : '/bienvenue/1';
    const timer = setTimeout(() => router.replace(next as Href), DURATION + 200);
    return () => clearTimeout(timer);
  }, [progress]);

  return (
    <View className="flex-1 overflow-hidden bg-canvas" accessibilityRole="progressbar" accessibilityLabel="Chargement de Kenno">
      <Blob blob={BLOBS.tl} place={{ left: 0, top: 0 }} vh={height} />
      <Blob blob={BLOBS.r} place={{ right: 0, top: height * 0.167 }} vh={height} />
      <Blob blob={BLOBS.b} place={{ left: 0, bottom: 0 }} vh={height} />
      <View className="flex-1 items-center justify-center">
        <Logo size={logoW / LOGO_RATIO} />
        <View className="mt-8 h-2 overflow-hidden rounded-full bg-[#ECEDEF]" style={{ width: barW }}>
          <Animated.View
            style={{ height: '100%', borderRadius: 999, backgroundColor: '#FECE1D', width: progress.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }}
          />
        </View>
      </View>
    </View>
  );
}
