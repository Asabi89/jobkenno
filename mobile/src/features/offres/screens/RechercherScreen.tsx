/**
 * Mockup #24 — Rechercher (prototype frontend/js/pages/p24-rechercher.js): search (text + natural language),
 * quick filters, recent / popular searches, latest offers. Desktop (24/10/2026) — ≥ 1024 px: 1280 px column, a centred
 * search bar like the home page (760 px), the recent / popular searches in a menu under it, results with count + sort, preview on the right;
 * ≥ 1280 px: a filter column on the left (contract, work mode, city).
 */
import { router, type Href } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, TextInput, View, useWindowDimensions, type TextInputInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Job } from '@/shared/types';
import { Sheet } from '@/features/profil/components/Sheet';
import { centred, useColumnPadding } from '@/shared/layout';
import { isSignedIn } from '@/shared/session';
import { store } from '@/shared/storage';
import { backgroundSync } from '@/shared/sync';
import { colors } from '@/shared/theme/tokens';
import { Button, Icon, TabBar, Text, cn, inputStyle, toast, typo, useBreakpoint, useTabBarSpace, type IconName } from '@/shared/ui';

import { jobsApi } from '../api';
import { PreviewPane } from '../components/JobPreview';
import { SearchCard } from '../components/SearchCard';
import {
  CONTRACTS,
  EXAMPLE,
  MODES,
  RADIUS,
  SALARIES,
  XP,
  filterCount,
  interpret,
  recentSearches,
  remember,
  searchState,
  understoodParts,
  type SearchState,
} from '../search';

/** Quick filter pill (30 px): yellow when active. */
function Pill({ active, icon, label, onPress, trailing }: { active: boolean; icon: IconName; label: string; onPress: () => void; trailing?: ReactNode }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      className={cn('h-[30px] flex-row items-center gap-1 rounded-full border px-2.5', active ? 'border-brand bg-brand' : 'border-line bg-white')}
    >
      <Icon name={icon} size={16} />
      <Text className={cn('text-[12px]', active ? 'font-semibold' : 'font-medium')}>{label}</Text>
      {trailing}
    </Pressable>
  );
}

function SectionHead({ title, action, onAction }: { title: string; action: string; onAction?: () => void }) {
  return (
    <View className="flex-row items-center justify-between">
      <Text accessibilityRole="header" className={typo.section}>
        {title}
      </Text>
      <Text accessibilityRole={onAction ? 'button' : undefined} onPress={onAction} className="text-[12.5px] text-muted">
        {action}
      </Text>
    </View>
  );
}

const SORTS: [string, string][] = [['pertinence', 'Pertinence'], ['match', 'Meilleur match']];

/** Desktop filter column row: radio (contract) or checkbox (work mode). */
function FilterRow({ on, icon, label, box, onPress }: { on: boolean; icon: IconName; label: string; box: 'radio' | 'check'; onPress: () => void }) {
  return (
    <Pressable accessibilityRole={box === 'radio' ? 'radio' : 'checkbox'} accessibilityState={{ checked: on }} onPress={onPress} className={cn('h-10 flex-row items-center gap-3 rounded-[10px] px-2.5', on && 'bg-brand-softer')}>
      <View className={cn('h-[18px] w-[18px] items-center justify-center border-[1.5px]', box === 'radio' ? 'rounded-full' : 'rounded-[5px]', on ? 'border-brand bg-brand' : 'border-[#C9CED6] bg-white')}>
        {on && <Icon name="check" size={12} strokeWidth={3.2} />}
      </View>
      <Icon name={icon} size={16} color={colors.muted} />
      <Text className={cn('text-[13.5px]', on && 'font-semibold')}>{label}</Text>
    </Pressable>
  );
}

const Caption = ({ children }: { children: string }) => <Text className="mt-4 text-[12px] font-semibold uppercase tracking-wide text-muted">{children}</Text>;

/** Advanced-filter sheet: salary minimum, experience, radius (prototype p24). */
function AdvancedSheet({ s, onApply, onReset, onClose }: { s: SearchState; onApply: (p: Partial<SearchState>) => void; onReset: () => void; onClose: () => void }) {
  const group = (label: string, name: 'salaryMin' | 'xp' | 'radius', list: [string, string][]) => (
    <View key={name}>
      <Text className="mt-4 text-[12px] font-semibold uppercase tracking-wide text-muted">{label}</Text>
      <View className="mt-1.5 gap-1">
        {list.map(([v, l]) => {
          const on = (s[name] || '') === v;
          return (
            <Pressable
              key={v || 'none'}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              onPress={() => onApply({ [name]: v })}
              className={cn('h-11 flex-row items-center gap-3 rounded-[12px] px-3', on && 'bg-brand-softer')}
            >
              <View className={cn('h-5 w-5 items-center justify-center rounded-full border-2', on ? 'border-brand' : 'border-[#C9CED6]')}>
                {on ? <View className="h-2.5 w-2.5 rounded-full bg-brand" /> : null}
              </View>
              <Text className={cn('text-[14px]', on && 'font-semibold')}>{l}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
  return (
    <Sheet title="Filtres avancés" maxWidth={480} onClose={onClose}>
      {group('Salaire minimum', 'salaryMin', SALARIES)}
      {group('Niveau d’expérience', 'xp', XP)}
      {group('Rayon', 'radius', RADIUS)}
      <Text className="mt-2 text-[11.5px] leading-snug text-muted">
        {/^\d+$/.test(s.radius || '')
          ? s.city
            ? `Offres à moins de ${s.radius} km de ${s.city} (distance réelle). Le télétravail reste proposé partout.`
            : 'Indiquez d’abord une ville : le rayon se calcule autour d’elle.'
          : 'Le rayon km se calcule autour de la ville saisie (distance réelle à vol d’oiseau).'}
      </Text>
      <View className="mt-4 flex-row gap-2">
        <View className="flex-1">
          <Button variant="outline" onPress={onReset}>
            Réinitialiser
          </Button>
        </View>
        <View className="flex-1">
          <Button onPress={onClose}>Voir les offres</Button>
        </View>
      </View>
    </Sheet>
  );
}

export function RechercherScreen() {
  const { md, lg } = useBreakpoint();
  const { width } = useWindowDimensions();
  const xl = width >= 1280;
  const insets = useSafeAreaInsets();
  const tabSpace = useTabBarSpace();
  const column = useColumnPadding('app');
  // Desktop site: the 1280 px column of the other pages.
  const pad = lg ? centred(width, 1280, 32) : column;
  const [sort, setSort] = useState(() => store.get('searchSort', 'pertinence'));
  const [cityInput, setCityInput] = useState(() => searchState().city);
  const [s, setS] = useState<SearchState>(searchState);
  const [input, setInput] = useState(() => searchState().q);
  const [understood, setUnderstood] = useState<{ parts: string[] } | null>(null);
  const [recent, setRecent] = useState(recentSearches);
  const [popular, setPopular] = useState<string[]>([]);
  const [selected, setSelected] = useState(() => store.get('searchSelected', ''));
  const [focused, setFocused] = useState(false);
  const [advOpen, setAdvOpen] = useState(false);
  const field = useRef<TextInputInstance>(null);

  const [realList, setRealList] = useState<Job[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [searchError, setSearchError] = useState<string | null>(null);

  const fetchResults = async () => {
    setLoading(true);
    setSearchError(null);
    try {
      let modeParam = s.modes.length === 1 ? (s.modes[0] === 'Télétravail' ? 'remote' : s.modes[0] === 'Hybride' ? 'hybrid' : 'onsite') : undefined;
      // Rayon « Télétravail uniquement » : applique réellement le filtre de mode côté serveur.
      if (s.radius === 'remote') modeParam = 'remote';
      // Rayon km réel : filtre côté serveur à la distance autour de la ville (ignoré sans ville).
      const radiusKm = s.radius && /^\d+$/.test(s.radius) ? Number(s.radius) : undefined;
      const res = await jobsApi.searchJobs({
        q: s.q || undefined,
        contract: s.contract ? s.contract.toLowerCase() : undefined,
        mode: modeParam,
        city: s.city || undefined,
        salary_min: s.salaryMin ? Number(s.salaryMin) : undefined,
        experience_level: s.xp || undefined,
        radius_km: radiusKm,
        // Un rayon autour d'une ville se lit mieux trié par distance (sauf tri « match » explicite).
        sort: sort === 'match' ? 'match' : radiusKm && s.city ? 'distance' : 'date',
      });
      setRealList(res.jobs);
      setTotal(res.total);
      if (res.jobs.length > 0) {
        setSelected((prev) => (res.jobs.some((j) => j.id === prev) ? prev : res.jobs[0].id));
      }
    } catch {
      setSearchError('Impossible de charger les résultats de recherche.');
    } finally {
      setLoading(false);
    }
  };

  const list = realList;
  const ids = list.map((j) => j.id);
  const current = ids.includes(selected) ? selected : ids[0] || '';
  const currentJob = list.find((j) => j.id === current) || list[0];
  const count = filterCount(s);

  const apply = (patch: Partial<SearchState>, understoodNow: { parts: string[] } | null = null) => {
    setS(store.set('search', { ...s, ...patch }));
    setUnderstood(understoodNow);
  };
  const keep = (q: string) => {
    if (!q) return;
    remember(q);
    setRecent(recentSearches());
  };
  const clearRecent = () => {
    store.set('recentSearches', []);
    setRecent([]);
    if (isSignedIn()) void backgroundSync(jobsApi.clearSearchHistory(), 'Historique de recherche');
  };
  const runNl = async (text: string) => {
    try {
      const raw = await jobsApi.interpretQuery(text);
      const res = (raw && raw.interpreted) ? raw.interpreted : raw;
      if (res && (res.q || res.keywords || res.contract || res.contract_type || res.city || res.work_modes || res.work_mode)) {
        const keywords = res.q || res.keywords || '';
        const contractVal = (res.contract || res.contract_type || '').toUpperCase();
        const rawModes = Array.isArray(res.work_modes) ? res.work_modes : res.work_mode ? [res.work_mode] : [];
        const modesVal = rawModes.map((m: string) => (m === 'remote' ? 'Télétravail' : m === 'hybrid' ? 'Hybride' : 'Présentiel'));
        const cityVal = res.city || '';

        const parts: string[] = [];
        if (keywords) parts.push(`Mots-clés : "${keywords}"`);
        if (contractVal) parts.push(`Contrat : ${contractVal}`);
        if (modesVal.length) parts.push(`Mode : ${modesVal.join(', ')}`);
        if (cityVal) parts.push(`Ville : ${cityVal}`);

        setInput(keywords || text);
        keep(text);
        apply(
          {
            q: keywords,
            contract: contractVal,
            modes: modesVal,
            city: cityVal,
          },
          { parts }
        );
        return;
      }
    } catch {
      // Fallback to local heuristic
    }
    const r = interpret(text);
    setInput(r.q);
    keep(text);
    apply({ q: r.q, contract: r.contract, modes: r.modes, city: r.city }, { parts: understoodParts(r) });
  };
  const open = (id: string) => {
    if (lg) setSelected(store.set('searchSelected', id));
    else router.push(`/offre/${id}` as Href);
  };
  const run = (text: string) => {
    field.current?.blur();
    setFocused(false);
    const cleaned = text.trim();
    setInput(cleaned);
    keep(cleaned);
    apply({ q: cleaned });
  };
  const moreFilters = () => setAdvOpen(true);

  // Relance la recherche serveur quand les critères changent. Appel différé en microtâche pour qu'aucun
  // setState ne soit déclenché de façon synchrone dans le corps de l'effet (react-hooks/set-state-in-effect).
  const modesKey = s.modes.join(',');
  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) void fetchResults();
    });
    return () => {
      active = false;
    };
    // fetchResults lit l'état courant par clôture ; les critères ci-dessous suffisent à le relancer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.q, s.contract, modesKey, s.city, s.salaryMin, s.xp, s.radius, sort]);

  // Tendances réelles (plateforme) + historique de recherche serveur du candidat connecté.
  useEffect(() => {
    let active = true;
    jobsApi.getPopularSearches().then((listResults) => active && setPopular(listResults));
    if (isSignedIn()) {
      jobsApi
        .getSearchHistory()
        .then((h) => active && h.length > 0 && setRecent(h.map((x) => x.query)))
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, []);

  // Recherche appliquée après une courte pause de frappe (debounce).
  useEffect(() => {
    const timer = setTimeout(() => {
      const trimmed = input.trim();
      if (trimmed !== (s.q || '')) apply({ q: trimmed });
    }, 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input]);

  const sectionPad = md ? undefined : { paddingHorizontal: 20 };

  const left = (
    <View style={lg ? { flex: xl ? 5 : 6, minWidth: 0 } : undefined}>
      {!xl && (
      <View className={lg ? '' : 'mt-5'} style={sectionPad}>
        <SectionHead title="Filtres rapides" action="Tout réinitialiser" onAction={() => (setInput(''), apply({ q: '', contract: '', modes: [], city: '', salaryMin: '', xp: '', radius: '' }))} />
        <View className="mt-2.5 flex-row flex-wrap gap-2">
          {CONTRACTS.map(([v, label, ic]) => (
            <Pill key={label} active={s.contract === v} icon={ic} label={label} onPress={() => apply({ contract: v })} />
          ))}
          {MODES.map(([m, ic]) => (
            <Pill key={m} active={s.modes.includes(m)} icon={ic} label={m} onPress={() => apply({ modes: s.modes.includes(m) ? s.modes.filter((x) => x !== m) : [...s.modes, m] })} />
          ))}
          {s.city ? <Pill active icon="map-pin" label={s.city} onPress={() => apply({ city: '' })} trailing={<Icon name="x" size={14} strokeWidth={2.4} />} /> : null}
          <Pill active={false} icon="plus" label="Plus de filtres" onPress={moreFilters} />
        </View>
      </View>
      )}

      {!lg && recent.length > 0 && (
      <View className="mt-5" style={sectionPad}>
        <SectionHead title="Recherches récentes" action="Tout effacer" onAction={clearRecent} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} className={md ? 'mt-2.5' : '-mx-5 mt-2.5'} contentContainerClassName={md ? 'gap-2' : 'gap-2 px-5'}>
          {recent.map((r) => (
            <Pressable key={r} accessibilityRole="button" onPress={() => run(r)} className="h-[34px] shrink-0 flex-row items-center gap-1.5 rounded-full bg-brand-softer px-3">
              <Icon name="clock-3" size={16} />
              <Text className="text-[12.5px] font-medium">{r}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
      )}

      {!lg && popular.length > 0 && (
      <View className="mt-5" style={sectionPad}>
        <SectionHead title="Recherches populaires" action="" />
        <View className="mt-2.5 flex-row flex-wrap gap-2">
          {popular.map((p) => (
            <Pressable key={p} accessibilityRole="button" onPress={() => run(p)} className="h-[32px] flex-row items-center gap-1.5 rounded-full border border-line bg-white px-3">
              <Icon name="trending-up" size={16} />
              <Text className="text-[12px]">{p}</Text>
            </Pressable>
          ))}
        </View>
      </View>
      )}

      <View className={cn(xl ? '' : 'mt-5 border-t border-line pt-4', lg && !xl && 'mt-4')} style={sectionPad}>
        {lg ? (
          <View className="flex-row items-center justify-between gap-3">
            <Text accessibilityRole="header" className={typo.section}>
              {s.q || count > 0 ? 'Résultats' : 'Dernières offres'}
            </Text>
            <View className="flex-row items-center gap-3">
              <Text className="text-[12.5px] text-muted">{total} offre(s)</Text>
              <View className="h-9 flex-row items-center gap-1 rounded-full border border-line bg-white pl-3 pr-1">
                <Text className="text-[12.5px]">Trier :</Text>
                {SORTS.map(([v, l]) => (
                  <Pressable key={v} accessibilityRole="radio" accessibilityState={{ checked: sort === v }} onPress={() => setSort(store.set('searchSort', v))} className={cn('h-7 justify-center rounded-full px-2.5', sort === v && 'bg-brand-soft')}>
                    <Text className={cn('text-[12.5px]', sort === v && 'font-semibold')}>{l}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          </View>
        ) : (
          <SectionHead title={s.q || count > 0 ? 'Résultats' : 'Dernières offres'} action={`${total} offre(s)`} />
        )}
        <View className="mt-3 gap-2.5">
          {loading ? (
            <View className="items-center justify-center p-8">
              <ActivityIndicator size="large" color={colors.brand.DEFAULT} />
              <Text className="mt-2 text-[13px] text-muted">Recherche en cours...</Text>
            </View>
          ) : searchError ? (
            <View className="items-center rounded-[16px] border border-line bg-white p-6">
              <Text className="font-display text-[15px] font-bold text-danger">{searchError}</Text>
              <Pressable accessibilityRole="button" onPress={fetchResults} className="mt-3 rounded-full bg-brand px-4 py-2">
                <Text className="text-[13px] font-semibold">Réessayer</Text>
              </Pressable>
            </View>
          ) : list.length ? (
            list.slice(0, 15).map((j) => (
              <SearchCard key={j.id} id={j.id} job={j} selected={lg && j.id === current} onPress={() => open(j.id)} />
            ))
          ) : (
            <View className="items-center rounded-[16px] border border-dashed border-line p-6">
              <Text className="font-display text-[15px] font-bold">Aucune offre trouvée</Text>
              <Text className="mt-1 text-center text-[12.5px] text-muted">On a cherché partout. Essayez un mot-clé plus large ou retirez un filtre.</Text>
            </View>
          )}
        </View>
      </View>
    </View>
  );

  const reset = () => (setInput(''), setCityInput(''), apply({ q: '', contract: '', modes: [], city: '', salaryMin: '', xp: '', radius: '' }));
  const aside = (
    <View
      accessibilityLabel="Filtres"
      className="w-[250px] rounded-[18px] border border-line bg-white p-4"
      // Kept in view while the results scroll, like the preview (web).
      style={[{ boxShadow: '0 1px 2px rgba(17,17,17,0.04), 0 4px 14px rgba(17,17,17,0.04)' }, Platform.OS === 'web' ? ({ position: 'sticky', top: 20 } as object) : null]}
    >
      <View className="flex-row items-center justify-between">
        <Text className="font-display text-[17px] font-bold">Filtres</Text>
        <Text accessibilityRole="button" onPress={reset} className="text-[12.5px] text-muted">
          Tout réinitialiser
        </Text>
      </View>
      <Caption>Contrat</Caption>
      <View className="mt-1.5">
        {CONTRACTS.map(([v, label, ic]) => (
          <FilterRow key={label} box="radio" on={s.contract === v} icon={ic} label={label} onPress={() => apply({ contract: v })} />
        ))}
      </View>
      <Caption>Mode de travail</Caption>
      <View className="mt-1.5">
        {MODES.map(([m, ic]) => (
          <FilterRow key={m} box="check" on={s.modes.includes(m)} icon={ic} label={m} onPress={() => apply({ modes: s.modes.includes(m) ? s.modes.filter((x) => x !== m) : [...s.modes, m] })} />
        ))}
      </View>
      <Caption>Ville</Caption>
      <View className="mt-1.5 h-10 flex-row items-center gap-2 rounded-[10px] border border-line bg-white px-3">
        <Icon name="map-pin" size={16} color={colors.muted} />
        <TextInput value={cityInput} onChangeText={setCityInput} onSubmitEditing={() => apply({ city: cityInput.trim() })} returnKeyType="search" placeholder="Ex. Paris, Lyon…" placeholderTextColor={colors.faint} accessibilityLabel="Ville" className="h-full min-w-0 flex-1 text-[13.5px] text-ink" style={[inputStyle(), { outlineWidth: 0 }]} />
      </View>
      <Pressable accessibilityRole="button" onPress={moreFilters} className="mt-4 flex-row items-center justify-center gap-2 rounded-[10px] border border-line bg-white py-2.5">
        <Icon name="sliders-horizontal" size={16} />
        <Text className="text-[13px] font-medium">Salaire, expérience, rayon</Text>
      </Pressable>
    </View>
  );
  const suggestItem = (icon: IconName, label: string) => (
    <Pressable key={`${icon}${label}`} accessibilityRole="button" onPress={() => run(label)} className="flex-row items-center gap-2.5 rounded-[10px] px-3 py-2 active:bg-field">
      <Icon name={icon} size={16} color={colors.muted} />
      <Text className="text-[13.5px]">{label}</Text>
    </Pressable>
  );
  const suggest = (
    <View className={cn('absolute inset-x-0 rounded-[16px] border border-line bg-white p-2', lg ? 'top-[64px]' : 'top-[56px]')} style={{ zIndex: 30, boxShadow: '0 12px 32px -12px rgba(17,17,17,0.25)' }}>
      {recent.length > 0 && (
        <View className="flex-row items-center justify-between px-3 pt-1">
          <Text className="text-[12px] font-semibold uppercase tracking-wide text-muted">Recherches récentes</Text>
          <Text accessibilityRole="button" onPress={clearRecent} className="text-[12px] text-muted">
            Tout effacer
          </Text>
        </View>
      )}
      {recent.map((r) => suggestItem('clock-3', r))}
      {popular.length > 0 && (
        <Text className="px-3 pt-2 text-[12px] font-semibold uppercase tracking-wide text-muted">Recherches populaires</Text>
      )}
      {popular.map((p) => suggestItem('trending-up', p))}
    </View>
  );

  return (
    <View className="flex-1 bg-canvas" style={{ paddingTop: md ? 0 : insets.top }}>
      <ScrollView className="flex-1" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: md ? pad : 0, paddingTop: md ? 24 : 0, paddingBottom: 16 + (md ? 0 : tabSpace) }}>
        {/* Above the columns: the desktop search menu opens over them (each web View is its own stacking level). */}
        <View className={md ? 'pt-4' : 'px-5 pt-4'} style={{ zIndex: 30 }}>
          <Text accessibilityRole="header" className={`${typo.page} text-[28px]`}>
            Rechercher
          </Text>
          <Text className="mt-1 text-[14px] leading-snug text-muted">Trouvez l’opportunité qui colle à vos compétences et à vos envies.</Text>
          {/* Desktop: centred, 760 px, like the home page's search bar. */}
          <View className="mt-4 flex-row gap-2.5" style={[{ zIndex: 30 }, lg ? { width: '100%', maxWidth: 760, alignSelf: 'center' } : null]}>
            <View className="min-w-0 flex-1">
            <View
              className={cn('min-w-0 flex-row items-center gap-2.5 pr-1.5', lg ? 'h-[58px] rounded-full border border-line bg-white pl-5' : 'h-[50px] rounded-[16px] bg-field pl-4')}
              style={focused ? { boxShadow: '0 0 0 2px rgba(254,206,29,0.75)' } : lg ? { boxShadow: '0 1px 2px rgba(17,17,17,0.04), 0 4px 14px rgba(17,17,17,0.04)' } : undefined}
            >
              <Icon name="search" size={20} strokeWidth={2.2} />
              <TextInput
                ref={field}
                value={input}
                onChangeText={setInput}
                onFocus={() => setFocused(true)}
                // Later, so a pick in the desktop menu lands before the menu closes.
                onBlur={() => setTimeout(() => setFocused(false), 150)}
                onSubmitEditing={() => {
                  keep(input.trim());
                  apply({ q: input.trim() });
                }}
                returnKeyType="search"
                placeholder="Quel poste recherchez-vous ?"
                placeholderTextColor={colors.faint}
                accessibilityLabel="Rechercher un poste"
                className="h-full min-w-0 flex-1 text-[14px] text-ink"
                style={inputStyle()}
              />
              {Boolean(input) && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Effacer la recherche"
                  onPress={() => {
                    setInput('');
                    apply({ q: '' });
                  }}
                  className="p-1.5"
                >
                  <Icon name="x" size={16} color={colors.muted} />
                </Pressable>
              )}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Interpréter en langage naturel"
                onPress={() => (input.trim() ? runNl(input.trim()) : toast('Décrivez ce que vous cherchez, en une phrase.', 'warning'))}
                className={cn('items-center justify-center bg-brand', lg ? 'h-11 w-11 rounded-full' : 'h-9 w-9 rounded-[10px]')}
              >
                <Icon name="sparkles" size={18} strokeWidth={2.2} />
              </Pressable>
            </View>
            {lg && focused && suggest}
            </View>
            {!xl && (
            <Pressable accessibilityRole="button" accessibilityLabel="Filtres" onPress={moreFilters} className="h-[50px] w-[50px] items-center justify-center rounded-[16px] border border-line bg-white">
              <Icon name="sliders-horizontal" size={20} strokeWidth={2.2} />
              {count > 0 && (
                <View className="absolute -right-1.5 -top-1.5 h-5 min-w-5 items-center justify-center rounded-full bg-brand px-1">
                  <Text className="text-[11px] font-bold">{count}</Text>
                </View>
              )}
            </Pressable>
            )}
          </View>
          <Pressable accessibilityRole="button" onPress={() => runNl(EXAMPLE)} className={cn('mt-3 w-full flex-row items-center gap-3 rounded-[16px] bg-brand-softer p-3', lg && 'max-w-[760px] self-center py-2')}>
            <View className="h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-soft">
              <Icon name="lightbulb" size={20} />
            </View>
            <View className="min-w-0 flex-1">
              <View className="flex-row items-center gap-2">
                <Text className="text-[13px] font-bold">Recherche en langage naturel</Text>
                <View className="rounded-md bg-brand-soft px-1.5 py-0.5">
                  <Text className="text-[9.5px] font-bold text-brand-strong">BETA</Text>
                </View>
              </View>
              <Text className="mt-0.5 text-[12.5px] leading-snug">« {EXAMPLE} »</Text>
            </View>
            <Icon name="chevron-right" size={20} color={colors.muted} />
          </Pressable>
          {understood && (
            <View className={cn('mt-2 rounded-[12px] bg-field px-3 py-2', lg && 'w-full max-w-[760px] self-center')}>
              {understood.parts.length ? (
                <Text className="text-[12px] text-muted">
                  <Text className="text-[12px] font-bold text-muted">Compris :</Text> {understood.parts.join(' · ')}. Modifiez les filtres si on s’est trompé.
                </Text>
              ) : (
                <Text className="text-[12px] text-muted">On n’a rien compris de précis… essayez avec un métier, un contrat ou une ville.</Text>
              )}
            </View>
          )}
        </View>

        {lg ? (
          <View className="flex-row items-start gap-6 pt-5">
            {xl && aside}
            {left}
            <PreviewPane id={current} job={currentJob} top={20} />
          </View>
        ) : (
          left
        )}
      </ScrollView>
      {!md && <TabBar active="rechercher" />}
      {advOpen && (
        <AdvancedSheet
          s={s}
          onApply={(p) => apply(p)}
          onReset={() => apply({ salaryMin: '', xp: '', radius: '' })}
          onClose={() => setAdvOpen(false)}
        />
      )}
    </View>
  );
}
