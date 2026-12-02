import { useLocalSearchParams } from 'expo-router';

import { OutilsScreen } from '@/features/profil/screens/OutilsScreen';

/** p39 — Connectez vos outils, step (frontend/js/pages/p39-outils.js). */
export default function OutilsStep() {
  const { step } = useLocalSearchParams<{ step: string }>();
  return <OutilsScreen step={step} />;
}
