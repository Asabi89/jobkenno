import { useLocalSearchParams } from 'expo-router';

import { RedirectionScreen } from '@/features/candidature/screens/RedirectionScreen';

/** p18 — Vous allez être redirigé (frontend/js/pages/p18-redirection.js). */
export default function Route() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <RedirectionScreen key={id} id={id} />;
}
