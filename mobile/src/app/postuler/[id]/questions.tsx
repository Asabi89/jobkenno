import { useLocalSearchParams } from 'expo-router';

import { QuestionsScreen } from '@/features/candidature/screens/QuestionsScreen';

/** p15 — Postuler, étape 2/3 « Questions du recruteur » (frontend/js/pages/p15-postuler-questions.js). */
export default function Route() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <QuestionsScreen key={id} id={id} />;
}
