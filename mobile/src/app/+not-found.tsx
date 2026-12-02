import { ErrorScreen } from '@/features/errors/ErrorScreen';

export default function NotFound() {
  return <ErrorScreen status={404} />;
}
