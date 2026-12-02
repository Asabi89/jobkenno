import { useLocalSearchParams } from 'expo-router';

import { MessagesScreen } from '@/features/messages/screens/MessagesScreen';

/** p44 — Messages, one conversation (frontend/js/pages/p44-messages.js). */
export default function Route() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <MessagesScreen id={id} />;
}
