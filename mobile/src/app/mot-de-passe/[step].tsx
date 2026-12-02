import { useLocalSearchParams } from 'expo-router';

import { MotDePasseScreen } from '@/features/auth/screens/MotDePasseScreen';

/** p03 — Mot de passe oublié, étapes envoye / nouveau / modifie / lien-expire / erreur. */
export default function Route() {
  const { step } = useLocalSearchParams<{ step: string }>();
  return <MotDePasseScreen key={step} step={step} />;
}
