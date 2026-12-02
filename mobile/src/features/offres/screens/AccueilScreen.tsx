/**
 * Mockup #7 — Accueil (prototype frontend/js/pages/p07-accueil.js): greeting, search, quick filters, offers.
 * < 768 px: phone layout (header, tab bar) · ≥ 768 px: navbar, centred search over the background pattern,
 * offers in 2 columns · ≥ 1024 px: offers list on the left, preview of the selected offer on the right.
 */
import { Link, router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, RefreshControl, ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Job } from '@/shared/types';
import { me as currentMe } from '@/features/profil/profile';
import { jobsApi } from '../api';
import { HeaderActions, useColumnPadding, useNavScroll } from '@/shared/layout';
import { useSession, useSignedIn } from '@/shared/session';
import { store } from '@/shared/storage';
import { colors, shadows } from '@/shared/theme/tokens';
import { Button, HeroPattern, Icon, Logo, TabBar, Text, inputStyle, typo, useBreakpoint, useTabBarSpace } from '@/shared/ui';

import { JobCard } from '../components/JobCard';
import { PreviewPane } from '../components/JobPreview';

const TYPES = ['CDI', 'CDD', 'Alternance', 'Stage', 'Freelance'];
const LEVELS: [string, string, number, number][] = [
  ['junior', 'Junior (< 2 ans)', 0, 75],
  ['mid', 'Confirmé', 75, 85],
  ['senior', 'Senior', 85, 101],
];

type Filters = { remote: boolean; type: string; level: string };
const DEFAULT_FILTERS: Filters = { remote: false, type: '', level: '' };

function greeting() {
  const h = new Date().getHours();
  if (h < 5) return 'Encore debout,';
  if (h < 18) return 'Bonjour,';
  return 'Bonsoir,';
}

const MONTHS = ['janv', 'févr', 'mars', 'avr', 'mai', 'juin', 'juil', 'août', 'sept', 'oct', 'nov', 'déc'];
/** '12 oct. 2024' → sortable number (newest first for signed-out visitors). */
const publishedKey = (s = '') => {
  const [d, m, y] = s.replace('.', '').split(' ');
  return Number(y) * 400 + MONTHS.indexOf(m) * 32 + Number(d);
};


/** Selected offer: kept if still in `ids`, otherwise the first one (prototype selectedIn). */
const selectedIn = (ids: string[], current: string) => (ids.includes(current) ? current : ids[0] || '');

function FilterChip({ label, active, icon, chevron, onPress, haspopup }: { label: string; active: boolean; icon?: 'wifi'; chevron?: boolean; onPress: () => void; haspopup?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active, expanded: haspopup ? false : undefined }}
      onPress={onPress}
      className={`h-[38px] shrink-0 flex-row items-center gap-1.5 rounded-full px-3.5 ${active ? 'bg-brand' : 'bg-field'}`}
    >
      {icon && <Icon name={icon} size={20} strokeWidth={2.4} />}
      <Text className="text-[14px] font-semibold">{label}</Text>
      {chevron && <Icon name="chevron-down" size={16} strokeWidth={2.4} />}
    </Pressable>
  );
}

/** Bottom sheet (phones) / centred dialog (≥ 768 px) to pick the contract type or the level (prototype menu()). */
function FilterMenu({ kind, f, onPick, onClose }: { kind: 'type' | 'level'; f: Filters; onPick: (v: string) => void; onClose: () => void }) {
  const { md } = useBreakpoint();
  const items = kind === 'type' ? TYPES.map((t) => [t, t]) : LEVELS.map((l) => [l[0], l[1]]);
  const current = kind === 'type' ? f.type : f.level;
  const row = (id: string, label: string) => {
    const on = current === id;
    return (
      <Pressable key={id || 'any'} accessibilityRole="menuitem" accessibilityState={{ selected: on }} onPress={() => onPick(id)} className={`h-11 w-full flex-row items-center justify-between rounded-[12px] px-3 ${on ? 'bg-brand-softer' : ''}`}>
        <Text className={`text-[15px] ${on ? 'font-semibold' : ''}`}>{label}</Text>
        {on && <Icon name="check" size={16} strokeWidth={3} />}
      </Pressable>
    );
  };
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Fermer" onPress={onClose} className={`flex-1 bg-ink/30 ${md ? 'items-center justify-center' : 'justify-end'}`}>
        <Pressable
          accessibilityRole="menu"
          onPress={() => {}}
          className={md ? 'w-[380px] rounded-[24px] bg-white p-5' : 'w-full rounded-t-[24px] bg-white p-5 pb-8'}
          style={md ? { boxShadow: shadows.card } : undefined}
        >
          <Text className="font-display text-[17px] font-bold">{kind === 'type' ? 'Type de contrat' : 'Niveau d’expérience'}</Text>
          <View className="mt-3 gap-1.5">
            {row('', 'Peu importe')}
            {items.map(([id, label]) => row(id, label))}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export function AccueilScreen() {
  const [downloadDismissed, setDownloadDismissed] = useState(false);
  const downloadUrl = process.env.EXPO_PUBLIC_ANDROID_DOWNLOAD_URL;
  const { width } = useWindowDimensions();
  const { md, lg } = useBreakpoint();
  const insets = useSafeAreaInsets();
  const pad = useColumnPadding('app');
  const onScroll = useNavScroll();
  const signedIn = useSignedIn();
  useSession();
  const tabSpace = useTabBarSpace();
  const me = currentMe();

  const [f, setF] = useState<Filters>(() => store.get('homeFilters', DEFAULT_FILTERS));
  const [selected, setSelected] = useState(() => store.get('homeSelected', ''));
  const [menu, setMenu] = useState<'type' | 'level' | null>(null);
  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [realJobs, setRealJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const PAGE_SIZE = 10;

  const loadJobs = async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setFetchError(null);
    try {
      const data = signedIn ? await jobsApi.getRecommendedJobs() : await jobsApi.getLatestJobs();
      setRealJobs(data);
      if (data.length > 0 && !selected) {
        setSelected(data[0].id);
      }
    } catch {
      setFetchError('Impossible de joindre le serveur pour charger les offres.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    let active = true;
    // Différé en microtâche : aucun setState synchrone dans le corps de l'effet (react-hooks/set-state-in-effect).
    Promise.resolve().then(() => {
      if (active) void loadJobs();
    });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signedIn]);

  const update = (patch: Partial<Filters>) => {
    setPage(1);
    setF(store.set('homeFilters', { ...f, ...patch }));
  };
  const filteredJobs = realJobs
    .filter((j) => !f.remote || j.mode === 'Télétravail')
    .filter((j) => !f.type || j.contract.toLowerCase() === f.type.toLowerCase())
    .filter((j) => {
      const lvl = LEVELS.find((l) => l[0] === f.level);
      if (!lvl) return true;
      // Sans score de match (invité / profil incomplet), l'offre n'entre dans aucun palier de niveau.
      return typeof j.match === 'number' && j.match >= lvl[2] && j.match < lvl[3];
    });
  const totalPages = Math.max(1, Math.ceil(filteredJobs.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const list = filteredJobs.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const ids = list.map((j) => j.id);
  const current = selectedIn(ids, selected);
  const currentJob = list.find((j) => j.id === current) || list[0];
  const lvl = LEVELS.find((l) => l[0] === f.level);

  const openJob = (id: string) => {
    // ≥ 1024 px a card selects the offer in the preview instead of opening the job page.
    if (lg) setSelected(store.set('homeSelected', id));
    else router.push(`/offre/${id}` as Href);
  };
  const search = () => {
    store.set('searchQuery', query.trim());
    router.push('/rechercher' as Href);
  };

  const hello = (size: number) =>
    signedIn ? (
      <>
        <Text className="font-sans font-normal leading-[1.05] tracking-normal text-muted" style={{ fontSize: size, lineHeight: size * 1.05 }}>
          {greeting()}
        </Text>
        {` ${me.firstName} 👋`}
      </>
    ) : (
      `${greeting().replace(',', '')} 👋`
    );

  // Content width inside the column (2 cards per row from 768 px, 1 per row with the preview from 1024 px).
  const inner = width - 2 * pad;
  const cardWidth = md && !lg ? (inner - 16) / 2 : undefined;

  return (
    <View className="flex-1 bg-canvas" style={{ paddingTop: md ? 0 : insets.top }}>
      {/* Phones: the header stays fixed above the scrolling page (product choice, the prototype lets it scroll).
          Signed in: bell + messages (prototype headerActions). Signed out, the bell replaces the « Entreprise » button:
          plain icon, no badge; it leads to « Compte requis ». */}
      {!md && (
        <View className="flex-row items-center justify-between bg-canvas px-5 pb-1 pt-3">
          <Logo size="md" />
          {signedIn ? (
            <HeaderActions large />
          ) : (
            <Pressable accessibilityRole="button" accessibilityLabel="Notifications" onPress={() => router.push('/notifications' as Href)} className="h-11 w-11 items-center justify-center">
              <Icon name="bell" size={28} />
            </Pressable>
          )}
        </View>
      )}
      <ScrollView
        className="flex-1"
        onScroll={onScroll}
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: md ? 0 : tabSpace }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => loadJobs(true)} colors={[colors.brand.DEFAULT]} tintColor={colors.brand.DEFAULT} />}
      >
        {md && <HeroPattern />}
        {/* Room for the navbar laid over the page (68 px) + the column's 24 px top padding. */}
        {md && <View style={{ height: 68 + 24 }} />}

        <View className={md ? 'pt-6' : 'px-5 pt-4'} style={md ? { paddingHorizontal: pad } : undefined}>
          {Platform.OS === 'web' && downloadUrl?.startsWith('https://') && !downloadDismissed && (
            <View className="mb-3 w-full max-w-[760px] flex-row items-center gap-2 self-center rounded-xl bg-brand-softer px-3 py-1">
              <Text className="min-w-0 flex-1 text-[13px] font-semibold">Kenno sur Android</Text>
              <Link href={downloadUrl as Href} asChild>
                <Button variant="pill" accessibilityRole="link" className="px-3">Télécharger</Button>
              </Link>
              <Pressable onPress={() => setDownloadDismissed(true)} accessibilityRole="button" accessibilityLabel="Fermer la bannière" className="h-10 w-10 items-center justify-center">
                <Icon name="x" size={16} />
              </Pressable>
            </View>
          )}
          {!md && (
            <View>
              <Text accessibilityRole="header" className={`${typo.display} text-[30px]`}>
                {hello(30)}
              </Text>
              <Text className="mt-1 text-[18px] text-muted">Prêt à dénicher la perle rare ?</Text>
            </View>
          )}

          <View
            className={
              md
                ? 'mx-auto mt-4 h-[58px] w-full max-w-[760px] flex-row items-center gap-3 rounded-full border border-line bg-white pl-5 pr-1.5'
                : 'mt-5 h-[48px] flex-row items-center gap-3 rounded-full bg-field px-4'
            }
            style={{
              boxShadow: [md ? shadows.card : '', searchFocused ? '0 0 0 2px rgba(254,206,29,0.75)' : ''].filter(Boolean).join(', ') || undefined,
            }}
          >
            <Icon name="search" size={24} strokeWidth={2.2} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              onSubmitEditing={search}
              onFocus={() => setSearchFocused(true)}
              onBlur={() => setSearchFocused(false)}
              returnKeyType="search"
              placeholder="Rechercher un job, une compétence, une boîte"
              placeholderTextColor={colors.muted}
              accessibilityLabel="Rechercher"
              className={`h-full min-w-0 flex-1 text-ink ${md ? 'text-[16px]' : 'text-[15px]'}`}
              style={inputStyle()}
            />
            {md && (
              <Button variant="pill" className="h-11 px-6" textClassName="text-[15px]" onPress={search}>
                Rechercher
              </Button>
            )}
          </View>

          {md ? (
            <View className="mt-4 flex-row flex-wrap justify-center gap-2.5">
              <Chips f={f} update={update} setMenu={setMenu} lvl={lvl} />
            </View>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-5 mt-4" contentContainerClassName="gap-2.5 px-5">
              <Chips f={f} update={update} setMenu={setMenu} lvl={lvl} />
            </ScrollView>
          )}

          {md && (
            <View className="mt-10">
              <Text accessibilityRole="header" className={`${typo.display} ${lg ? 'text-[34px]' : 'text-[30px]'}`}>
                {hello(lg ? 34 : 30)}{' '}
                {/* Inline span: inherits the title's line-height (1.05) like in the prototype. */}
                <Text className="font-sans text-[18px] font-normal leading-[1.05] tracking-normal text-muted">
                  Prêt à dénicher la perle rare ?
                </Text>
              </Text>
            </View>
          )}
        </View>

        <View className={`pb-6 pt-6 ${lg ? 'flex-row items-start gap-6' : ''}`} style={{ paddingHorizontal: pad }}>
          <View style={lg ? { flex: 6, minWidth: 0 } : undefined}>
            <View className="flex-row items-center justify-between">
              <Text accessibilityRole="header" className={`font-display font-bold ${md ? 'text-[22px]' : 'text-[20px]'}`}>
                {signedIn ? 'Recommandé pour vous' : 'Dernières offres'}
              </Text>
              <Text accessibilityRole="link" onPress={() => router.push((signedIn ? '/premier-matching' : '/rechercher') as Href)} className="text-[15px] text-muted">
                Tout voir
              </Text>
            </View>
            {loading ? (
              <View className="mt-8 items-center justify-center py-12">
                <ActivityIndicator size="large" color={colors.brand.DEFAULT} />
                <Text className="mt-3 text-[14px] text-muted">Chargement des offres en direct...</Text>
              </View>
            ) : fetchError ? (
              <View className="mt-3 items-center rounded-[18px] border border-red-200 bg-red-50 p-6">
                <Icon name="triangle-alert" size={32} color={colors.danger.DEFAULT} />
                <Text className="mt-2 font-display text-[16px] font-bold text-red-900">Erreur de connexion</Text>
                <Text className="mt-1 text-center text-[13px] text-red-700">{fetchError}</Text>
                <Button variant="ghost" className="mt-4" onPress={() => loadJobs()}>
                  Réessayer
                </Button>
              </View>
            ) : list.length ? (
              <>
                <View className={`mt-3 ${md && !lg ? 'flex-row flex-wrap gap-4' : 'gap-3'}`}>
                  {list.map((j) => (
                    <View key={j.id} style={cardWidth ? { width: cardWidth } : undefined}>
                      <JobCard id={j.id} job={j} fill={Boolean(cardWidth)} selected={lg && j.id === current} onPress={() => openJob(j.id)} />
                    </View>
                  ))}
                </View>
                {totalPages > 1 && (
                  <View className="mt-5 flex-row flex-wrap items-center justify-between gap-2 rounded-[16px] border border-line bg-white px-4 py-3">
                    <Button
                      variant="ghost"
                      className="h-9 px-3"
                      textClassName="text-[12.5px]"
                      disabled={safePage <= 1}
                      left={<Icon name="chevron-left" size={16} strokeWidth={2.2} />}
                      onPress={() => {
                        const prev = Math.max(1, safePage - 1);
                        setPage(prev);
                        const nextSlice = filteredJobs.slice((prev - 1) * PAGE_SIZE, prev * PAGE_SIZE);
                        if (nextSlice[0]) setSelected(nextSlice[0].id);
                      }}
                    >
                      Précédent
                    </Button>
                    <View className="flex-row items-center gap-1.5">
                      {Array.from({ length: totalPages }, (_, i) => i + 1).map((pNum) => {
                        const active = pNum === safePage;
                        return (
                          <Pressable
                            key={pNum}
                            accessibilityRole="button"
                            onPress={() => {
                              setPage(pNum);
                              const nextSlice = filteredJobs.slice((pNum - 1) * PAGE_SIZE, pNum * PAGE_SIZE);
                              if (nextSlice[0]) setSelected(nextSlice[0].id);
                            }}
                            className={`h-8 min-w-[32px] items-center justify-center rounded-full px-2.5 ${
                              active ? 'bg-brand' : 'bg-field'
                            }`}
                          >
                            <Text className={`text-[12.5px] font-bold ${active ? 'text-ink' : 'text-muted'}`}>
                              {pNum}
                            </Text>
                          </Pressable>
                        );
                      })}
                    </View>
                    <Button
                      variant="ghost"
                      className="h-9 px-3"
                      textClassName="text-[12.5px]"
                      disabled={safePage >= totalPages}
                      right={<Icon name="chevron-right" size={16} strokeWidth={2.2} />}
                      onPress={() => {
                        const next = Math.min(totalPages, safePage + 1);
                        setPage(next);
                        const nextSlice = filteredJobs.slice((next - 1) * PAGE_SIZE, next * PAGE_SIZE);
                        if (nextSlice[0]) setSelected(nextSlice[0].id);
                      }}
                    >
                      Suivant
                    </Button>
                  </View>
                )}
              </>
            ) : (
              <View className="mt-3 items-center rounded-[18px] border border-dashed border-line p-6">
                <Text className="font-display text-[16px] font-bold">Aucune offre avec ces filtres</Text>
                <Text className="mt-1 text-center text-[13px] text-muted">Même en cherchant sous le canapé. Essayez d’en retirer un.</Text>
                <Button variant="ghost" className="mt-3" onPress={() => update({ remote: false, type: '', level: '' })}>
                  Réinitialiser les filtres
                </Button>
              </View>
            )}
          </View>
          {lg && <PreviewPane id={current} job={currentJob} top={88} />}
        </View>
      </ScrollView>
      {!md && <TabBar active="accueil" />}
      {menu && (
        <FilterMenu
          kind={menu}
          f={f}
          onClose={() => setMenu(null)}
          onPick={(v) => {
            update(menu === 'type' ? { type: v } : { level: v });
            setMenu(null);
          }}
        />
      )}
    </View>
  );
}

function Chips({ f, update, setMenu, lvl }: { f: Filters; update: (p: Partial<Filters>) => void; setMenu: (m: 'type' | 'level') => void; lvl?: [string, string, number, number] }) {
  return (
    <>
      <FilterChip label="Télétravail" icon="wifi" active={f.remote} onPress={() => update({ remote: !f.remote })} />
      <FilterChip label={f.type || 'Type'} chevron haspopup active={Boolean(f.type)} onPress={() => setMenu('type')} />
      <FilterChip label={lvl ? lvl[1].split(' ')[0] : 'Expérience'} chevron haspopup active={Boolean(f.level)} onPress={() => setMenu('level')} />
      <Pressable accessibilityLabel="Tous les filtres" onPress={() => router.push('/rechercher' as Href)} className="h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full bg-field">
        <Icon name="sliders-horizontal" size={20} strokeWidth={2.2} />
      </Pressable>
    </>
  );
}
