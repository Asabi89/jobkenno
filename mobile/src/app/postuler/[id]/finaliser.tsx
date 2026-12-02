import { useLocalSearchParams } from 'expo-router';

import { RecapCandidatureScreen } from '@/features/candidature/screens/RecapCandidatureScreen';

/** p15 — Postuler, étape 3/3 « Récapitulatif » (frontend/js/pages/p15-postuler-final.js). */
export default function Route() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <RecapCandidatureScreen key={id} id={id} />;
}
