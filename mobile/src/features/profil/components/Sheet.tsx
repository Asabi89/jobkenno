import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { shadows } from '@/shared/theme/tokens';
import { Icon, IconButton, Text, cn, useBreakpoint } from '@/shared/ui';

/**
 * Form sheet of the profile screens (p28, p29, p30): bottom sheet with 24 px top corners on phones, centred
 * dialog from 768 px; backdrop ink/30 closes it. Header = title (or a custom node) + ✕.
 */
export function Sheet({
  title,
  onClose,
  maxWidth = 560,
  children,
}: {
  title: ReactNode;
  onClose: () => void;
  maxWidth?: number;
  children: ReactNode;
}) {
  const { md } = useBreakpoint();
  const { bottom } = useSafeAreaInsets();
  const android = Platform.OS === 'android';
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent={android} navigationBarTranslucent={android}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} className="flex-1">
        <Pressable
          accessibilityLabel="Fermer"
          onPress={onClose}
          className={cn('flex-1 bg-ink/30', md ? 'items-center justify-center p-6' : 'justify-end')}
        >
          <Pressable
            onPress={() => {}}
            className={cn('max-h-[88%] w-full bg-white', md ? 'rounded-[24px]' : 'rounded-t-[24px]')}
            style={md ? { maxWidth, boxShadow: shadows.card } : undefined}
          >
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerClassName="p-5" contentContainerStyle={!md && android ? { paddingBottom: 20 + bottom } : undefined}>
              <View className="flex-row items-center justify-between gap-2">
                {typeof title === 'string' ? (
                  <Text accessibilityRole="header" className="font-display text-[18px] font-bold">
                    {title}
                  </Text>
                ) : (
                  title
                )}
                <IconButton accessibilityLabel="Fermer" onPress={onClose}>
                  <Icon name="x" size={20} strokeWidth={2.2} />
                </IconButton>
              </View>
              {children}
            </ScrollView>
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}
