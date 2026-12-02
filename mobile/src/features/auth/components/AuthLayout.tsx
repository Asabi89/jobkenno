import type { ReactNode, RefObject } from 'react';
import { ScrollView, View, type TextInputInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { centred, useBareMain } from '@/shared/layout';
import { Logo, PublicFooter, useBreakpoint } from '@/shared/ui';

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** showErrors(): focus the first field in error, in the order the checks were made. */
export function focusFirst(errors: Record<string, string>, refs: Record<string, RefObject<TextInputInstance | null>>) {
  const first = Object.keys(errors)[0];
  if (first) refs[first]?.current?.focus();
  return Object.keys(errors).length === 0;
}

/**
 * Sign-up / login page (prototype p05 / p06): one scrolling column, logo on phones (the brand panel carries it
 * from 768 px), form, then the public footer. From 768 px: .is-bare .screen-scroll, a centred 560 px column
 * (at least 32 px of side padding) with 24 px on top, plus the form's own md:pt-*.
 */
/** `head`: a row of its own (shown at every size) instead of the phone logo, e.g. back arrow + logo (p42). */
export function AuthLayout({ children, logoPad, formTop, head }: { children: ReactNode; logoPad: string; formTop: number; head?: ReactNode }) {
  const { md } = useBreakpoint();
  const insets = useSafeAreaInsets();
  // The page sits next to the brand panel: the column is centred in what is left.
  const main = useBareMain();
  const column = md ? centred(main, 560, 32) : 0;
  return (
    <View className="flex-1 bg-canvas kenno-screen-enter" style={{ paddingTop: md ? 0 : insets.top }}>
      <ScrollView className="flex-1" showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: column, paddingTop: md ? 24 : 0, flexGrow: md ? undefined : 1 }}>
        <View className={md ? 'pb-2' : 'px-[30px] pb-2 pt-3'} style={md ? { paddingTop: formTop } : undefined}>
          {head}
          {!md && !head && (
            <View className={logoPad}>
              <Logo size="md" />
            </View>
          )}
          {children}
        </View>
        {/* Phones: the footer sits at the bottom of the screen when the form is shorter (product choice; the prototype
            puts it right after the form), with just the system bar's room below. */}
        <View className={md ? 'pb-6' : 'px-[30px]'} style={md ? undefined : { marginTop: 'auto', paddingBottom: Math.max(16, insets.bottom) }}>
          <PublicFooter />
        </View>
      </ScrollView>
    </View>
  );
}
