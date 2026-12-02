/**
 * Phone header actions, signed in (prototype ui.js headerActions): the bell with its yellow dot, then the messages
 * icon with the unread count (it replaces the profile avatar, request of 23/10). `large`: home page sizes.
 */
import { router, type Href } from 'expo-router';
import { Pressable, View } from 'react-native';

import { useMessages } from '@/api/messages';
import { Icon, Text } from '@/shared/ui';

export function HeaderActions({ large = false }: { large?: boolean }) {
  const { unread } = useMessages();
  const box = large ? 'h-11 w-11' : 'h-10 w-10';
  const size = large ? 28 : 24;
  return (
    <View className="flex-row items-center gap-2">
      <Pressable accessibilityRole="button" accessibilityLabel="Notifications (3 non lues)" onPress={() => router.push('/notifications' as Href)} className={`${box} items-center justify-center`}>
        <Icon name="bell" size={size} />
        <View className="absolute right-2 top-1.5 h-3 w-3 rounded-full border-2 border-canvas bg-brand" />
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Messages${unread ? ` (${unread} non lus)` : ''}`}
        onPress={() => router.push('/messages' as Href)}
        className={`${box} items-center justify-center`}
      >
        <Icon name="message-square-text" size={size} />
        {unread > 0 && (
          <View className="absolute -right-0.5 top-0 h-[19px] min-w-[19px] items-center justify-center rounded-full border-2 border-canvas bg-danger px-1">
            <Text className="text-[10.5px] font-bold leading-[13px] text-[#fff]">{unread}</Text>
          </View>
        )}
      </Pressable>
    </View>
  );
}
