import * as Clipboard from 'expo-clipboard';
import { Platform, Share } from 'react-native';

import { toast } from '@/shared/ui';

export async function shareJob(id: string, title: string) {
  const origin = (process.env.EXPO_PUBLIC_SITE_URL || 'https://ekenno.com').replace(/\/+$/, '');
  const url = `${origin}/offre/${encodeURIComponent(id)}`;
  if (Platform.OS === 'web' && typeof navigator.share === 'function') {
    try {
      if (navigator.canShare?.({ title, url }) ?? true) {
        await navigator.share({ title, url });
        return;
      }
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return;
    }
  }
  try {
    if (Platform.OS === 'ios') {
      await Share.share({ title, url });
    } else if (Platform.OS === 'android') {
      await Share.share({ title, message: url });
    } else {
      await Clipboard.setStringAsync(url);
      toast('Lien de l’offre copié.', 'success');
    }
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') return;
    if (Platform.OS === 'web') {
      window.prompt('Copiez le lien de l’offre', url);
    } else {
      toast('Impossible de partager le lien.', 'error');
    }
  }
}
