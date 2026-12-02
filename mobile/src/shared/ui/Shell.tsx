import { Image, useImage, type ImageSource } from 'expo-image';
import { Link, router, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { Platform, Pressable, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { publicSiteOrigin } from '@/shared/api/client';
import { colors, shadows } from '@/shared/theme/tokens';

import { Button, IconButton } from './Button';
import { GlassTabBar, useGlassBarSpace } from './GlassTabBar';
import { Icon, type IconName } from './Icon';
import { Logo } from './Logo';
import { Text } from './Text';
import { typo } from './typo';
import { UnderlinedLink } from './Visuals';

const go = (href: string) => router.push(href as Href);

/** Breakpoints of the prototype (Tailwind md / lg). */
export function useBreakpoint() {
  const { width } = useWindowDimensions();
  return { width, md: width >= 768, lg: width >= 1024 };
}

/* ------------------------------------------------------------------ TopBar */

/** Back chevron + optional centred title + right slot (prototype topBar). Back = history, else `backTo`. */
/**
 * Phone bar: back arrow, title, actions. `crumbs` (desktop site, ≥ 1024 px): the breadcrumb replaces the arrow and the
 * title, the actions stay at the right end of the row.
 */
export function TopBar({ title = '', right, backTo = '/', crumbs }: { title?: ReactNode; right?: ReactNode; backTo?: string; crumbs?: [string, string?][] }) {
  const { width } = useWindowDimensions();
  if (crumbs && width >= 1024) {
    return (
      <View className="h-14 flex-row items-center justify-between gap-3 px-3">
        <View className="min-w-0 flex-1">
          <Breadcrumb crumbs={crumbs} />
        </View>
        {right ? <View className="flex-row items-center gap-0.5">{right}</View> : null}
      </View>
    );
  }
  return (
    <View className="h-12 shrink-0 flex-row items-center justify-between px-3">
      <IconButton accessibilityLabel="Retour" onPress={() => (router.canGoBack() ? router.back() : router.replace(backTo as Href))}>
        <Icon name="chevron-left" size={24} strokeWidth={2.2} />
      </IconButton>
      {typeof title === 'string' ? (
        <Text accessibilityRole="header" className="font-display text-[16px] font-bold">
          {title}
        </Text>
      ) : (
        title
      )}
      <View className="min-w-10 flex-row items-center justify-end gap-0.5">{right}</View>
    </View>
  );
}

/**
 * Desktop breadcrumb (≥ 1024 px, request of 24/10/2026 — prototype ui.js breadcrumb): replaces the phone's
 * « ‹ Titre » bar. `crumbs`: [[label, href], …, [label]] — the last one is the current page.
 */
export function Breadcrumb({ crumbs }: { crumbs: [string, string?][] }) {
  return (
    <View role="navigation" accessibilityLabel="Fil d’Ariane" className="h-14 flex-row items-center gap-2">
      {crumbs.map(([label, href], i) => {
        const last = i === crumbs.length - 1;
        return (
          <View key={i} className={last ? 'min-w-0 shrink flex-row items-center gap-2' : 'shrink-0 flex-row items-center gap-2'}>
            {i > 0 && <Icon name="chevron-right" size={16} color={colors.faint} />}
            {last || !href ? (
              <Text numberOfLines={1} className="shrink text-[13.5px] font-semibold">
                {label}
              </Text>
            ) : (
              <Text accessibilityRole="link" onPress={() => router.push(href as Href)} className="text-[13.5px] text-muted">
                {label}
              </Text>
            )}
          </View>
        );
      })}
    </View>
  );
}

/* ------------------------------------------------------------------ TabBar */

/** Extra room at the end of a scrolling page that shows the tab bar: the iPhone bar floats over the content. */
export function useTabBarSpace() {
  const glass = useGlassBarSpace();
  return Platform.OS === 'ios' ? glass : 0;
}

export const TABS: [string, string, IconName][] = [
  ['accueil', 'Accueil', 'house'],
  ['rechercher', 'Rechercher', 'search'],
  ['favoris', 'Favoris', 'bookmark'],
  ['candidatures', 'Candidatures', 'file-text'],
  ['profil', 'Profil', 'user-round'],
];

/**
 * 5-tab bottom navigation, phones only (prototype tabBar + .tabbar / .tab).
 * On iPhone: the floating Liquid Glass bar instead (product choice, mockup ecrana/Ecrana/navbar (1).png); screens
 * add `useTabBarSpace()` at the end of their scroll so the last items can go above it.
 */
export function TabBar({ active }: { active: string }) {
  const insets = useSafeAreaInsets();
  if (Platform.OS === 'ios') return <GlassTabBar tabs={TABS} active={active} />;
  return (
    <View accessibilityRole="tablist" className="shrink-0 flex-row border-t border-line bg-white px-1 pt-2" style={{ paddingBottom: Math.max(8, insets.bottom) }}>
      {TABS.map(([key, label, ic]) => {
        const on = key === active;
        return (
          <Pressable
            key={key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            onPress={() => {
              if (on) return;
              router.replace(`/${key}` as Href);
            }}
            className="flex-1 items-center gap-1"
          >
            <Icon name={ic} size={23} strokeWidth={on ? 2.2 : 1.8} color={on ? colors.brand.strong : colors.muted} />
            {/* One line, like the prototype; on a narrow phone « Candidatures » shrinks slightly instead of wrapping. */}
            <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} className={`text-[11px] ${on ? 'font-semibold text-brand-strong' : 'font-medium text-muted'}`}>
              {label}
            </Text>
            <View className={`h-1 w-1 rounded-full ${on ? 'bg-brand-strong' : 'bg-transparent'}`} />
          </Pressable>
        );
      })}
    </View>
  );
}

/* --------------------------------------------------------------- BottomCta */

/** Bottom action area (.bottom-cta): canvas background, safe-area padding. */
export function BottomCta({ children, className = '' }: { children: ReactNode; className?: string }) {
  const insets = useSafeAreaInsets();
  return (
    <View className={`shrink-0 bg-canvas px-5 pt-3 ${className}`} style={{ paddingBottom: Math.max(14, insets.bottom) }}>
      {children}
    </View>
  );
}

/* ------------------------------------------------------------------ TopNav */

/** Signed-out visitors: entry point for companies, in place of notifications + profile (prototype companyCta). */
export function CompanyCta() {
  const { width } = useBreakpoint();
  return (
    // Like the prototype's inline-flex link: it may shrink in a crowded navbar and wrap its label.
    <Link href={`${publicSiteOrigin()}/recruteur/home/` as Href} asChild>
      <Button variant="pill" accessibilityRole="link" className="h-11 shrink gap-2 px-5" left={<Icon name="building-2" size={18} />}>
        <Text className="shrink text-center font-display text-[14px] font-bold">
          {width >= 640 ? 'Entreprise · Publiez vos offres' : 'Entreprise'}
        </Text>
      </Button>
    </Link>
  );
}

const NAV_LINKS = TABS.filter(([key]) => key !== 'profil');
/** Routes that belong to a nav entry without being its exact path (prototype NAV_MATCH). */
const NAV_MATCH: Record<string, string> = { offre: 'rechercher', postuler: 'rechercher', alertes: 'profil', outils: 'profil', parametres: 'profil', notifications: 'notifications', messages: 'messages', entretiens: 'candidatures' };

export function navActive(path: string) {
  const first = path.split('/')[1] || 'accueil';
  return NAV_MATCH[first] || first;
}

/**
 * Horizontal navigation bar, ≥ 768 px (prototype topNav + .topnav / .nav-link):
 * logo, main sections, then notifications + profile (signed in) or the company CTA (signed out).
 */
export function TopNav({ path, signedIn, avatar, unread = 0, transparent = false, scrolled = false }: { path: string; signedIn: boolean; avatar: ImageSource | number; unread?: number; transparent?: boolean; scrolled?: boolean }) {
  const { width, lg } = useBreakpoint();
  const active = navActive(path);
  const pad = Math.max(24, (width - 1200) / 2);
  return (
    <View
      accessibilityRole="header"
      // .has-deco .topnav: transparent over the page decoration, then white 90 % + card shadow once scrolled.
      className={`h-[68px] shrink-0 flex-row items-center gap-6 border-b ${transparent && !scrolled ? 'border-transparent bg-transparent' : transparent ? 'border-line bg-white/90' : 'border-line bg-white'}`}
      style={{ paddingLeft: pad, paddingRight: pad, ...(transparent && scrolled ? { boxShadow: shadows.card, backdropFilter: 'blur(8px)' } : null) }}
    >
      <Pressable
        accessibilityLabel="Kenno, accueil"
        onPress={() => {
          if (active !== 'accueil') router.replace('/accueil' as Href);
        }}
        className="shrink-0"
      >
        <Logo size="sm" />
      </Pressable>
      <View className={`flex-row items-center ${lg ? 'ml-8 gap-8' : 'ml-4 gap-6'}`}>
        {NAV_LINKS.map(([key, label, ic]) => {
          const on = key === active;
          return (
            <Pressable
              key={key}
              accessibilityRole="link"
              accessibilityState={{ selected: on }}
              onPress={() => {
                if (on) return;
                router.replace(`/${key}` as Href);
              }}
              className="h-[68px] flex-row items-center gap-2 px-1"
            >
              {lg && <Icon name={ic} size={19} strokeWidth={on ? 2.2 : 1.9} color={on ? colors.ink : colors.muted} />}
              <Text className={`text-[14.5px] ${on ? 'font-semibold text-ink' : 'font-medium text-muted'}`}>{label}</Text>
              {on && <View className="absolute inset-x-0 bottom-0 h-[3px] rounded-t-full bg-brand" />}
            </Pressable>
          );
        })}
      </View>
      <View className="ml-auto min-w-0 shrink flex-row items-center gap-3">
        {signedIn ? (
          <>
            <Pressable
              accessibilityLabel="Notifications (3 non lues)"
              onPress={() => go('/notifications')}
              className={`h-10 w-10 items-center justify-center rounded-full border border-line ${active === 'notifications' ? 'bg-brand-soft' : 'bg-white'}`}
            >
              <Icon name="bell" size={20} />
              <View className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full border-2 border-white bg-brand" />
            </Pressable>
            <Pressable
              accessibilityLabel={`Messages${unread ? ` (${unread} non lus)` : ''}`}
              onPress={() => go('/messages')}
              className={`h-10 w-10 items-center justify-center rounded-full border border-line ${active === 'messages' ? 'bg-brand-soft' : 'bg-white'}`}
            >
              <Icon name="message-square-text" size={20} />
              {unread > 0 && (
                <View className="absolute -right-1 -top-1 h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-white bg-danger px-1">
                  <Text className="text-[10px] font-bold leading-[12px] text-[#fff]">{unread}</Text>
                </View>
              )}
            </Pressable>
            <Pressable accessibilityLabel="Mon profil" onPress={() => go('/profil')} className={`flex-row items-center gap-2.5 rounded-full py-1 pl-1 pr-3 ${active === 'profil' ? 'bg-brand-soft' : ''}`}>
              <Image source={avatar} contentFit="cover" className="rounded-full" style={{ width: 36, height: 36 }} />
              {lg && <Text className="text-[14px] font-semibold">Profil</Text>}
            </Pressable>
          </>
        ) : (
          <CompanyCta />
        )}
      </View>
    </View>
  );
}

/* -------------------------------------------------------------- BrandPanel */

export type Aside = { img?: ImageSource | number; title?: ReactNode; titleAccent?: ReactNode; text?: string };

const ASIDE_DEFAULT = {
  img: require('../../../assets/illu/intro-2.png'),
  title: 'Le job qui vous ressemble,',
  titleAccent: 'sans chercher pendant des heures.',
  text: 'Kenno compare votre profil aux offres tech et vous explique pourquoi elles vous correspondent.',
};

/** Left panel of the auth / onboarding split layout, ≥ 768 px (prototype brandPanel + .brand-panel). */
export function BrandPanel(aside: Aside) {
  const { width, height } = { ...useWindowDimensions() };
  const a = { ...ASIDE_DEFAULT, ...aside };
  const size = Math.min(40, Math.max(28, width * 0.03));
  // .h-display text-[clamp(28px,3vw,40px)]: the size is computed, so the em-based leading and tracking are too.
  const heading = { fontSize: size, lineHeight: size * 1.05, letterSpacing: size * -0.02 };
  // <img class="w-full max-w-[460px] max-h-[46vh] object-contain">: as wide as the panel allows, the image's own
  // proportions for the height, capped at 46 % of the window (then the picture is letterboxed inside).
  const picture = useImage(a.img);
  const boxWidth = Math.min(460, Math.min(width * 0.42, 620) - 80);
  const boxHeight = picture ? Math.min(height * 0.46, (boxWidth * picture.height) / picture.width) : height * 0.46;
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" className="h-full w-[42%] max-w-[620px] shrink-0 justify-between overflow-hidden bg-brand-softer p-10">
      <Logo size="lg" />
      {/* mix-blend-multiply: the illustrations' white background melts into the yellow panel. */}
      <View className="mx-auto my-6" style={{ width: boxWidth, height: boxHeight, mixBlendMode: 'multiply' }}>
        <Image source={a.img} contentFit="contain" className="h-full w-full" />
      </View>
      <View>
        <Text className={typo.display} style={heading}>
          {a.title}
          {'\n'}
          <Text className={`${typo.display} text-brand-strong`} style={heading}>
            {a.titleAccent}
          </Text>
        </Text>
        <Text className="mt-4 max-w-[440px] text-[16px] leading-relaxed text-muted">{a.text}</Text>
      </View>
    </View>
  );
}

/* ------------------------------------------------------------ PublicFooter */

export const FOOTER_LINKS: [string, string][] = [
  ['/faq', 'FAQ'],
  ['/confidentialite', 'Confidentialité'],
  ['/conditions', 'Conditions d’utilisation'],
  ['/contact', 'Contact'],
];

/** Footer with the info links, shared by login, sign-up and the public info pages (prototype publicFooter). */
export function PublicFooter({ current = '' }: { current?: string }) {
  return (
    <View className="mt-8 items-center border-t border-line pb-2 pt-5">
      <View accessibilityRole="menu" className="flex-row flex-wrap justify-center gap-x-5 gap-y-2">
        {FOOTER_LINKS.map(([href, label]) => {
          const on = current === href;
          return on ? (
            <UnderlinedLink key={href} label={label} onPress={() => go(href)} className="text-[13px] font-medium text-ink" />
          ) : (
            <Text key={href} accessibilityRole="link" onPress={() => go(href)} className="text-[13px] font-medium text-muted">
              {label}
            </Text>
          );
        })}
      </View>
      <Text className="mt-3 text-[12px] text-faint">© {new Date().getFullYear()} Kenno · Fait avec ☕ et un ours très motivé</Text>
    </View>
  );
}
