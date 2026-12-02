import { Image } from 'expo-image';
import { useState } from 'react';
import { View } from 'react-native';

import { useSession } from '@/shared/session';
import { Icon } from '@/shared/ui';

import { avatarPhoto } from '../profile';

export function ProfileAvatar({ size }: { size: number }) {
  const { data: session } = useSession();
  const source = avatarPhoto(session);
  const [unavailable, setUnavailable] = useState<string>();
  const showPhoto = source && source.uri !== unavailable;

  return (
    <View
      testID="profile-avatar"
      accessibilityLabel={showPhoto ? undefined : 'Avatar par défaut'}
      className="shrink-0 items-center justify-center overflow-hidden border border-line bg-white"
      style={{ width: size, height: size, borderRadius: size / 2 }}
    >
      {showPhoto ? (
        <Image
          source={source}
          accessibilityLabel="Photo de profil"
          contentFit="cover"
          style={{ width: '100%', height: '100%' }}
          onError={() => setUnavailable(source.uri)}
        />
      ) : (
        <Icon name="user-round" size={size * 0.48} strokeWidth={1.8} />
      )}
    </View>
  );
}
