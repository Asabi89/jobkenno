import { useLocalSearchParams } from 'expo-router';

import { RedirigeScreen } from '@/features/candidature/screens/RedirigeScreen';

/** p19 — Candidature à finaliser, redirection (frontend/js/pages/p19-envoyee-redirection.js). */
export default function Route() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <RedirigeScreen key={id} id={id} />;
}
