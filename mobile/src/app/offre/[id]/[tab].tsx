import { useLocalSearchParams } from 'expo-router';

import { OffreScreen } from '@/features/offres/screens/OffreScreen';

/** p08 — Détail de l’offre opened on a tab: /offre/:id/match | entreprise | avis. */
export default function OffreTabRoute() {
  const { id, tab } = useLocalSearchParams<{ id: string; tab: string }>();
  return <OffreScreen key={`${id}/${tab}`} id={id} tab={tab} />;
}
