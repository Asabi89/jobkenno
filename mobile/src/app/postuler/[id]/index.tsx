import { useLocalSearchParams } from 'expo-router';

import { DossierScreen } from '@/features/candidature/screens/DossierScreen';

/** p16 — Postuler, étape 1/3 « Votre dossier » (frontend/js/pages/p16-postuler.js). */
export default function Route() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <DossierScreen key={id} id={id} />;
}
