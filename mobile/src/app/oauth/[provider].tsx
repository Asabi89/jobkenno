import { useLocalSearchParams } from 'expo-router';

import { OAuthScreen } from '@/features/auth/screens/OAuthScreen';

/** p48 — Autorisation d'un fournisseur OAuth (frontend/js/pages/p48-oauth.js). */
export default function Route() {
  const { provider } = useLocalSearchParams<{ provider: string }>();
  return <OAuthScreen provider={provider} />;
}
