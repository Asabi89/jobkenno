import '../global.css';
// Synchronous localStorage on iOS / Android (SQLite); the browser's own on web. Used by shared/storage/store.
import 'expo-sqlite/localStorage/install';

// className on third-party components (expo-image) — must run before any screen renders.
import '@/shared/ui/interop';

import { QueryClientProvider } from '@tanstack/react-query';
import { Asset } from 'expo-asset';
import { useFonts } from 'expo-font';
import { Image } from 'expo-image';
import { Stack, type ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { CookieBanner } from '@/features/consent/CookieBanner';
import { ErrorScreen } from '@/features/errors/ErrorScreen';
import { ALL_ASSETS } from '@/shared/assets';
import { loadTokens, queryClient } from '@/shared/api';
import { AppShell } from '@/shared/layout';
import { useColors } from '@/shared/theme/tokens';
import { FONT_FILES } from '@/shared/theme/fonts';
import { initTheme } from '@/shared/theme/theme';
import { ConfirmHost, ToastHost } from '@/shared/ui';

if (Platform.OS !== 'web') void SplashScreen.preventAutoHideAsync();
// Honour the saved light / dark / system preference before the first screen paints.
initTheme();

export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  return <ErrorScreen status={500} retry={retry} />;
}

/**
 * Images are put in expo-image's memory + disk cache behind the splash screen, so screens show them at once.
 * Mostly useful in Expo Go, where each image otherwise comes from the dev server on first display; an installed
 * build ships them inside the app. Never waits more than 5 s. The browser loads them itself.
 */
function preloadImages() {
  if (Platform.OS === 'web') return Promise.resolve();
  const urls = ALL_ASSETS.map((m) => Asset.fromModule(m).uri);
  return Promise.race([Image.prefetch(urls, 'memory-disk').catch(() => false), new Promise((r) => setTimeout(r, 5000))]);
}

/** Root: global styles (NativeWind), fonts, images, app shell (navbar / brand panel / access guard), cookie banner, alerts. */
export default function RootLayout() {
  const colors = useColors();
  const [loaded, error] = useFonts(FONT_FILES);
  const [images, setImages] = useState(Platform.OS === 'web');
  // Jetons de session lus dans le stockage sécurisé avant le premier écran (sinon l'app se croirait déconnectée).
  const [session, setSession] = useState(false);

  useEffect(() => {
    preloadImages().then(() => setImages(true));
    loadTokens().finally(() => setSession(true));
  }, []);

  useEffect(() => {
    if (Platform.OS !== 'web' && (loaded || error) && images && session) void SplashScreen.hideAsync();
  }, [loaded, error, images, session]);

  if ((!loaded && !error) || !images || !session) return null;

  return (
    <QueryClientProvider client={queryClient}>
    <SafeAreaProvider>
      {/* Gesture root: the iPhone tab bar's draggable blob (react-native-gesture-handler). */}
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.canvas }}>
        <AppShell>
          <Stack
            screenOptions={{
              headerShown: false,
              contentStyle: { backgroundColor: colors.canvas },
              animation: 'fade',
              animationDuration: 220,
              animationTypeForReplace: 'push',
              gestureEnabled: true,
              animationMatchesGesture: true,
            }}
          />
        </AppShell>
        <CookieBanner />
        <ToastHost />
        <ConfirmHost />
      </GestureHandlerRootView>
    </SafeAreaProvider>
    </QueryClientProvider>
  );
}
