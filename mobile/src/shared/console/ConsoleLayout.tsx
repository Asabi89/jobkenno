/**
 * Console layout of Kenno Recruit (ATS) and Kenno Admin — prototype frontend/js/components/console.js + the console
 * rules of components.css: sidebar + top bar + content.
 *   ≥ 1280 px  full sidebar (225 px), ☰ folds it into an icon rail (choice kept per space: `consoleFold:<space>`);
 *   1024–1279  icon rail (72 px), ☰ unfolds it;
 *   < 1024 px  no sidebar: ☰ opens it as a drawer over the page (backdrop, ✕, back button); the search becomes an
 *              icon below 640 px.
 * The sidebar has rounded right corners (18 px) and fits short screens: tighter entries up to 900 px high, the help
 * card reduced to its button up to 760 px, the list scrolls on its own beyond that (24/10/2026).
 */
import { Image } from 'expo-image';
import { router, type Href } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BackHandler, Pressable, ScrollView, TextInput, View, useWindowDimensions, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { asset } from '@/shared/assets';
import { store } from '@/shared/storage';
import { colors } from '@/shared/theme/tokens';
import { Icon, Logo, Text, cn, inputStyle, toast } from '@/shared/ui';

import { SPACES, SPACE_LINKS, type Space } from './spaces';

/** Console screens migrated (Lots C and D fully implemented). */
const READY = [
  '/recruit',
  '/recruit/dashboard',
  '/recruit/jobs',
  '/recruit/candidates',
  '/recruit/pipeline',
  '/recruit/interviews',
  '/recruit/offers',
  '/recruit/hiring',
  '/recruit/talent-pool',
  '/recruit/messages',
  '/recruit/analytics',
  '/recruit/team',
  '/recruit/company',
  '/recruit/career-page',
  '/recruit/settings',
  '/recruit/compare',
  '/recruit/evaluation',
  '/admin',
  '/admin/overview',
  '/admin/companies',
  '/admin/jobs',
  '/admin/candidates',
  '/admin/moderation',
  '/admin/reports',
  '/admin/users',
  '/admin/billing',
  '/admin/health',
  '/admin/settings',
  '/catalogue-console',
];

/** Where a sidebar entry leads. */
const open = (href: string) => {
  if (href === '/accueil' || READY.includes(href)) return router.push(href as Href);
  toast('Cet écran arrive avec les lots C (Recruit) et D (Admin) de la migration.');
};

function SpaceLogo({ space, height, mark = false }: { space: Space; height: number; mark?: boolean }) {
  if (space === 'admin') {
    // Green bear logo (ecrana/Ecrana/kenoo-admin.png, 640 × 160): the bear only when folded.
    return (
      <View style={{ height, width: mark ? height * 1.15 : height * 4, overflow: 'hidden' }}>
        <Image source={asset('ecrana/Ecrana/kenoo-admin.png')} contentFit="cover" contentPosition="left" accessibilityLabel="Kenno Admin" style={{ height, width: height * 4 }} />
      </View>
    );
  }
  return <Logo size={height} mark={mark} />;
}

function Sidebar({ space, active, rail, drawer, onClose }: { space: Space; active: string; rail: boolean; drawer: boolean; onClose: () => void }) {
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const s = SPACES[space];
  // Short desktop screens (laptops): tighter entries, then the help card reduced to its button.
  const short = !drawer && height <= 900;
  const tiny = !drawer && height <= 760;
  const linkH = tiny ? 34 : short ? 38 : 44;
  return (
    <View
      accessibilityLabel={`Navigation ${space === 'recruit' ? 'Kenno Recruit' : 'Kenno Admin'}`}
      className="overflow-hidden border-r border-[#EEF0F3] bg-white"
      style={{
        width: drawer ? undefined : rail ? 72 : 225,
        borderTopRightRadius: 18,
        borderBottomRightRadius: 18,
        paddingTop: 12 + (drawer ? insets.top : 0),
        paddingBottom: 14 + (drawer ? insets.bottom : 0),
        paddingHorizontal: rail ? 10 : 12,
        flex: drawer ? 1 : undefined,
      }}
    >
      <View className={cn('h-10 flex-row items-center', rail ? 'justify-center' : 'px-3')} style={{ marginBottom: short ? 8 : 14 }}>
        <SpaceLogo space={space} height={rail ? 34 : 36} mark={rail} />
        {drawer && (
          <Pressable accessibilityRole="button" accessibilityLabel="Fermer le menu" onPress={onClose} className="ml-auto h-10 w-10 items-center justify-center rounded-full">
            <Icon name="x" size={20} strokeWidth={2.2} />
          </Pressable>
        )}
      </View>
      <ScrollView className="min-h-0 flex-1" showsVerticalScrollIndicator contentContainerStyle={{ gap: short ? 2 : 4 }}>
        {s.nav.map(([key, label, ic, badge]) => {
          const on = key === active;
          const fg = on && space === 'admin' ? '#fff' : on ? colors.ink : '#2B2F38';
          return (
            <Pressable
              key={key}
              accessibilityRole="link"
              accessibilityLabel={label}
              accessibilityState={{ selected: on }}
              onPress={() => {
                onClose();
                open(`${s.base}/${key}`);
              }}
              className={cn('flex-row items-center rounded-[10px]', rail ? 'justify-center' : 'gap-[14px] pl-[14px] pr-3', !on && 'active:bg-[#F4F5F7]')}
              style={{ height: linkH, backgroundColor: on ? s.accent : undefined }}
            >
              <View>
                <Icon name={ic} size={21} strokeWidth={on ? 2.1 : 1.9} color={fg} />
                {rail && badge ? <View className="absolute -right-[3px] -top-[2px] h-2 w-2 rounded-full border-[1.5px] border-white bg-danger" /> : null}
              </View>
              {!rail && (
                <Text numberOfLines={1} className={cn('flex-1', short ? 'text-[14px]' : 'text-[14.5px]', on && 'font-semibold')} style={{ color: fg }}>
                  {label}
                </Text>
              )}
              {!rail && badge ? (
                <View className="h-[22px] min-w-[22px] items-center justify-center rounded-full bg-danger px-1.5">
                  <Text className="text-[11.5px] font-semibold text-[#fff]">{badge}</Text>
                </View>
              ) : null}
            </Pressable>
          );
        })}
      </ScrollView>
      {!rail && (
        <View className="mt-3 rounded-[12px] border border-[#E9EBEF]" style={{ padding: tiny ? 8 : 14, paddingBottom: tiny ? 8 : 12 }}>
          {!tiny && (
            <View className="flex-row gap-3">
              <Icon name="headset" size={24} strokeWidth={1.9} />
              <View className="min-w-0 flex-1">
                <Text className="text-[13.5px] font-semibold">Need help?</Text>
                <Text className="mt-0.5 text-[12px] leading-snug text-muted">Get support or check our documentation.</Text>
              </View>
            </View>
          )}
          <Pressable accessibilityRole="button" onPress={() => toast('Support : bientôt disponible dans la démo.')} className={cn('h-9 w-full items-center justify-center rounded-[10px] bg-field', !tiny && 'mt-3')}>
            <Text className="text-[12.5px] font-semibold">Contact support</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

function TopBar({ space, compact, phone, onMenu }: { space: Space; compact: boolean; phone: boolean; onMenu: () => void }) {
  const { width } = useWindowDimensions();
  const s = SPACES[space];
  const [menu, setMenu] = useState(false);
  const [searching, setSearching] = useState(false);
  const [q, setQ] = useState('');
  const search = (
    <View className="h-[38px] flex-row items-center gap-2.5 rounded-[10px] bg-[#F4F5F7] px-[14px]" style={phone ? { position: 'absolute', left: 8, right: 8, top: 12, zIndex: 10 } : { width: Math.min(462, width * 0.4) }}>
      <Icon name="search" size={18} strokeWidth={2} color={colors.muted} />
      <TextInput
        value={q}
        onChangeText={setQ}
        autoFocus={phone}
        onBlur={() => setSearching(false)}
        onSubmitEditing={() => q.trim() && toast(`Recherche « ${q.trim()} » : bientôt dans la démo.`)}
        returnKeyType="search"
        placeholder={s.search}
        placeholderTextColor="#8A91A0"
        accessibilityLabel="Rechercher"
        className="h-full min-w-0 flex-1 text-[13.5px] text-ink"
        style={[inputStyle(), { outlineWidth: 0 }]}
      />
    </View>
  );
  return (
    <View className="h-[62px] shrink-0 flex-row items-center border-b border-[#EEF0F3] bg-white" style={{ gap: phone ? 6 : 14, paddingLeft: 16, paddingRight: phone ? 12 : 24, zIndex: 20 }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Afficher ou réduire le menu" onPress={onMenu} className="h-10 w-10 items-center justify-center rounded-full">
        <Icon name="menu" size={22} strokeWidth={2} />
      </Pressable>
      {compact && <SpaceLogo space={space} height={30} mark />}
      {(!phone || searching) && search}
      <View className="ml-auto flex-row items-center" style={{ gap: phone ? 6 : 12 }}>
        {phone && (
          <Pressable accessibilityRole="button" accessibilityLabel="Rechercher" onPress={() => setSearching(true)} className="h-10 w-10 items-center justify-center rounded-full">
            <Icon name="search" size={20} strokeWidth={2} />
          </Pressable>
        )}
        <Pressable accessibilityRole="button" accessibilityLabel="Notifications" onPress={() => toast('3 notifications non lues (démo).')} className="h-10 w-10 items-center justify-center rounded-full">
          <Icon name="bell" size={21} strokeWidth={1.9} />
          <View className="absolute right-[9px] top-[8px] h-2 w-2 rounded-full border border-white bg-danger" />
        </Pressable>
        <View>
          <Pressable accessibilityRole="button" accessibilityLabel={`Compte ${s.account[0]}, changer d’espace`} onPress={() => setMenu(!menu)} className="flex-row items-center gap-2.5 rounded-full py-1 pl-1 pr-1">
            {space === 'admin' ? (
              <View className="h-10 w-10 items-center justify-center rounded-full bg-[#2F6FE4]">
                <Text className="text-[14px] font-semibold text-[#fff]">AD</Text>
              </View>
            ) : (
              <View className="h-10 w-10 items-center justify-center rounded-full bg-brand">
                <Icon name="building-2" size={20} strokeWidth={2} />
              </View>
            )}
            {width >= 768 && (
              <>
                <View>
                  <Text className="text-[14px] font-semibold leading-tight">{s.account[0]}</Text>
                  <Text className="text-[12px] leading-tight text-muted">{s.account[1]}</Text>
                </View>
                <Icon name="chevron-down" size={16} strokeWidth={2.2} />
              </>
            )}
          </Pressable>
          {menu && (
            <View className="absolute right-0 top-12 w-56 rounded-[12px] border border-[#EEF0F3] bg-white p-1.5" style={{ boxShadow: '0 10px 15px -3px rgba(0,0,0,0.1), 0 4px 6px -4px rgba(0,0,0,0.1)', zIndex: 50 }}>
              <Text className="px-3 py-1 text-[11px] uppercase tracking-wide text-faint">Demo: switch space</Text>
              {SPACE_LINKS.map(([href, label, ic]) => (
                <Pressable
                  key={href}
                  accessibilityRole="link"
                  onPress={() => {
                    setMenu(false);
                    open(href);
                  }}
                  className="flex-row items-center gap-2.5 rounded-[8px] px-3 py-2 active:bg-[#F4F5F7]"
                >
                  <Icon name={ic} size={16} strokeWidth={2} />
                  <Text className={cn('text-[13px]', href === s.base && 'font-semibold')}>{label}</Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>
      </View>
    </View>
  );
}

export function ConsoleLayout({ space = 'recruit', active, children }: { space?: Space; active: string; children: ReactNode }) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [folded, setFolded] = useState(() => store.get<boolean>(`consoleFold:${space}`, false));
  const [drawerOpen, setDrawerOpen] = useState(false);
  const scroll = useRef<ScrollViewInstance>(null);
  const drawer = width < 1024;
  // ≥ 1280: full unless folded; 1024–1279: rail unless unfolded (☰ toggles the other state).
  const rail = !drawer && (width >= 1280 ? folded : !folded);

  useEffect(() => {
    if (!drawerOpen) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => (setDrawerOpen(false), true));
    return () => sub.remove();
  }, [drawerOpen]);

  const toggle = () => {
    if (drawer) return setDrawerOpen(true);
    setFolded(store.set(`consoleFold:${space}`, !folded));
  };
  const pad = width < 640 ? { paddingTop: 18, paddingHorizontal: 16 } : width < 1024 ? { paddingTop: 18, paddingHorizontal: 20 } : { paddingTop: 16, paddingLeft: 30, paddingRight: 22 };

  return (
    <View className="flex-1 flex-row bg-[#F8F9FB] kenno-screen-enter" style={{ paddingTop: drawer ? insets.top : 0 }}>
      {!drawer && <Sidebar space={space} active={active} rail={rail} drawer={false} onClose={() => {}} />}
      <View className="min-w-0 flex-1">
        <TopBar space={space} compact={drawer} phone={width < 640} onMenu={toggle} />
        <ScrollView ref={scroll} className="min-h-0 flex-1" contentContainerStyle={[pad, { paddingBottom: 28 + insets.bottom, maxWidth: 1600 }]}>
          {children}
        </ScrollView>
      </View>
      {drawer && drawerOpen && (
        <>
          <Pressable accessibilityLabel="Fermer le menu" onPress={() => setDrawerOpen(false)} className="absolute inset-0 bg-ink/35" style={{ zIndex: 30 }} />
          <View className="absolute bottom-0 left-0 top-0" style={{ width: Math.min(290, width * 0.84), zIndex: 40, boxShadow: '0 0 40px rgba(17,17,17,0.18)' }}>
            <Sidebar space={space} active={active} rail={false} drawer onClose={() => setDrawerOpen(false)} />
          </View>
        </>
      )}
    </View>
  );
}
