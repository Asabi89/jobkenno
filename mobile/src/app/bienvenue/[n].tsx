import { useLocalSearchParams } from 'expo-router';

import { IntroScreen } from '@/features/bienvenue/screens/IntroScreen';

/** p01 — Bienvenue, slide n (frontend/js/pages/p01-intro.js). */
export default function Route() {
  const { n } = useLocalSearchParams<{ n: string }>();
  return <IntroScreen n={n} />;
}
