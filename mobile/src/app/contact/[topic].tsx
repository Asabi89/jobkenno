import { useLocalSearchParams } from 'expo-router';

import { AideScreen } from '@/features/infos/screens/AideScreen';

/** p46 — Nous contacter; /contact/donnees, /contact/recruteur… preselect the subject. */
export default function Route() {
  const { topic } = useLocalSearchParams<{ topic: string }>();
  return <AideScreen key={topic} page="contact" topic={topic} />;
}
