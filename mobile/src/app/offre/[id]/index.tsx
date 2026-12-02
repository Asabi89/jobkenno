import { useLocalSearchParams } from 'expo-router';

import { OffreScreen } from '@/features/offres/screens/OffreScreen';

/** p08 — Détail de l’offre (frontend/js/pages/p08-offre.js), tab Aperçu. */
export default function OffreRoute() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <OffreScreen key={id} id={id} />;
}
