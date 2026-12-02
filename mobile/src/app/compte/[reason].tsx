import { useLocalSearchParams } from 'expo-router';

import { CompteScreen } from '@/features/compte/screens/CompteScreen';

/** p41 — Compte requis, with the feature that was asked for (/compte/favoris, /compte/postuler…). */
export default function Route() {
  const { reason } = useLocalSearchParams<{ reason: string }>();
  return <CompteScreen key={reason} reason={reason} />;
}
