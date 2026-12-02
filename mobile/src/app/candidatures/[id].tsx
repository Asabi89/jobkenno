import { useLocalSearchParams } from 'expo-router';

import { CandidatureDetailScreen } from '@/features/espace/screens/CandidatureDetailScreen';

/** p34 — Détail de la candidature (frontend/js/pages/p34-detail-candidature.js). */
export default function Route() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <CandidatureDetailScreen key={id} id={id} />;
}
