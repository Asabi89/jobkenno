import { useLocalSearchParams } from 'expo-router';

import { EnvoyeeScreen } from '@/features/candidature/screens/EnvoyeeScreen';

/** p20 — Candidature envoyée (frontend/js/pages/p20-envoyee.js). */
export default function Route() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <EnvoyeeScreen key={id} id={id} />;
}
