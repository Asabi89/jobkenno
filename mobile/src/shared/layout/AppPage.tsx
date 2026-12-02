import { useEffect, useRef, type ReactNode } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  TextInput,
  View,
  useWindowDimensions,
  type ScrollViewInstance,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { cn, useBreakpoint, useTabBarSpace } from '@/shared/ui';

import { COLUMN, centred } from './page';

type Width = keyof typeof COLUMN;

/**
 * App page with the navbar layout (prototype .is-app + optional `width`):
 * - phones: header fixed above an inner scroll, px-5 content, .bottom-cta on canvas;
 * - from 768 px the document scrolls: header and content scroll together, content on a centred column
 *   (1040 / 920 / 760 px, at least 24 px, 24 px on top), the action bar stays at the bottom, white with a border.
 * Header paddings: `.screen > header` max(20px, (100% - 1080px) / 2) — `.is-narrow > header` max(12px, (100% - 800px) / 2),
 * `.is-medium > header` max(12px, (100% - 960px) / 2). TopBar has its own 12 px, so they are passed minus 12.
 */
export function useAppColumns(width: Width = 'app') {
  const { width: w } = useWindowDimensions();
  const { md, lg } = useBreakpoint();
  // Desktop site (≥ 1024 px, 24/10/2026): every app page on the same 1280 px column (the home page has its own).
  if (lg) {
    const side = centred(w, 1280, 32);
    return { md, bar: side - 12, head: side, body: side };
  }
  const head = !md ? 12 : width === 'app' ? centred(w, 1080, 20) : centred(w, width === 'narrow' ? 800 : 960, 12);
  return {
    md,
    /** Around a TopBar (which adds its own 12 px). */
    bar: head - 12,
    /** .screen-head (page heads under the bar): 20 px on phones (px-5), the content column from 768 px. */
    head: md ? centred(w, COLUMN[width], 24) : 20,
    body: md ? centred(w, COLUMN[width], 24) : 20,
  };
}

/**
 * Keyboard on iOS / Android (edge to edge: the window is not resized): the page is lifted above the keyboard
 * (KeyboardAvoidingView, so the action bar stays visible) and the focused field is scrolled into view when it would
 * end up under the keyboard or the action bar. The web needs neither: the browser does it.
 */
function useKeyboardScroll(scroll: React.RefObject<ScrollViewInstance | null>, bottomHeight: React.RefObject<number>) {
  const y = useRef(0);
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const reveal = (keyboardTop: number) => {
      const input = TextInput.State.currentlyFocusedInput();
      input?.measureInWindow((_x, top, _w, height) => {
        const limit = keyboardTop - bottomHeight.current - 16;
        if (top + height > limit) scroll.current?.scrollTo({ y: y.current + top + height - limit, animated: true });
      });
    };
    const sub = Keyboard.addListener('keyboardDidShow', (e) => setTimeout(() => reveal(e.endCoordinates.screenY), 50));
    return () => sub.remove();
  }, [scroll, bottomHeight]);
  return (offset: number) => (y.current = offset);
}

/**
 * `tabBar`: the phone tab bar (hidden from 768 px, where the navbar takes over); `pb`: the page's own bottom padding
 * (.screen-scroll pb-*); `bottomRow`: phone action bar with its buttons side by side instead of stacked.
 * `aside`: desktop layout (≥ 1024 px, prototype .is-apply, request of 24/10/2026) — a 1280 px page: header on the
 * full width, the content on the left with its actions under it (no sticky bar), `aside` in a 360 px column on the
 * right, kept in view while scrolling on the web. Phones and tablets ignore it.
 */
export function AppPage({
  width = 'app',
  header,
  bottom,
  bottomRow = false,
  tabBar,
  children,
  phonePad = 20,
  pb = 16,
  aside,
}: {
  width?: Width;
  header?: ReactNode;
  bottom?: ReactNode;
  bottomRow?: boolean;
  tabBar?: ReactNode;
  children: ReactNode;
  phonePad?: number;
  pb?: number;
  aside?: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { md, body } = useAppColumns(width);
  const tabSpace = useTabBarSpace();
  const scroll = useRef<ScrollViewInstance>(null);
  const bottomHeight = useRef(0);
  const onScrollY = useKeyboardScroll(scroll, bottomHeight);
  const { lg } = useBreakpoint();
  const { width: w } = useWindowDimensions();
  const wide = lg && !!aside;
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'web' ? undefined : 'padding'}
      // Pages with a tab bar keep it behind the keyboard, as native tab bars do (only the focus scrolling applies).
      enabled={!tabBar || md}
      className="flex-1 bg-canvas kenno-screen-enter"
      style={{ paddingTop: md ? 0 : insets.top }}
    >
      {!md && header}
      <ScrollView
        ref={scroll}
        className="flex-1"
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        onScroll={(e) => onScrollY(e.nativeEvent.contentOffset.y)}
      >
        {md && header}
        {wide ? (
            <View className="flex-row items-start gap-10" style={{ paddingHorizontal: centred(w, 1280, 32), paddingBottom: 32 + insets.bottom }}>
            <View className="min-w-0 flex-1">
              {children}
              {bottom ? <View className="flex-row items-center justify-end gap-3 pt-6">{bottom}</View> : null}
            </View>
            <View className="w-[360px]" style={Platform.OS === 'web' ? ({ position: 'sticky', top: 24 } as object) : undefined}>
              {aside}
            </View>
          </View>
        ) : (
          <View
            style={{
              paddingHorizontal: md ? body : phonePad,
              paddingTop: md ? 24 : 0,
              paddingBottom: pb + (tabBar && !md ? tabSpace : bottom ? 0 : insets.bottom),
            }}
          >
            {children}
          </View>
        )}
      </ScrollView>
      {bottom && !wide ? (
        <View onLayout={(e) => (bottomHeight.current = e.nativeEvent.layout.height)}>
          <AppBottom width={width} row={bottomRow}>
            {bottom}
          </AppBottom>
        </View>
      ) : null}
      {!md && tabBar}
    </KeyboardAvoidingView>
  );
}

/**
 * .bottom-cta — phones: canvas, px-5 pt-3 pb max(14px, safe area), children stacked (buttons full width);
 * from 768 px: white bar with a top border on the content column, buttons in a row on the right at their natural
 * width (min 220 px; the prototype's pt-3 still wins on top: 12 px above, 14 below).
 */
export function AppBottom({
  width = 'app',
  row = false,
  children,
}: {
  width?: Width;
  row?: boolean;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const { md, body } = useAppColumns(width);
  return md ? (
    <View
      className="shrink-0 flex-row items-center justify-end border-t border-line bg-white"
      style={{ gap: 12, paddingTop: 12, paddingBottom: 14 + insets.bottom, paddingHorizontal: body }}
    >
      {children}
    </View>
  ) : (
    <View
      className={cn('shrink-0 gap-2.5 bg-canvas px-5 pt-3', row && 'flex-row')}
      style={{ paddingBottom: 14 + insets.bottom }}
    >
      {children}
    </View>
  );
}

/** Classes of a .bottom-cta button from 768 px (natural width, min 220 px; the primary one gets 28 px sides). */
export const ctaButton = (md: boolean, primary = true) => (md ? `w-auto min-w-[220px] ${primary ? 'px-7' : ''}` : '');
