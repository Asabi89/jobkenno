import { ErrorScreen } from '@/features/errors/ErrorScreen';

export default function ExpiredSession() {
  return <ErrorScreen status="session" />;
}
