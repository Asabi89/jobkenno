import { router, type Href } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { shareJob } from '@/features/offres/share';
import { Sheet } from '@/features/profil/components/Sheet';
import { Bookmark, SkillChips } from '@/features/offres/components/JobParts';
import { getCachedJob } from '@/features/offres/cache';
import { syncSavedJobsFromBackend, toggleSaved, useSavedIds } from '@/features/offres/saved';
import { savedApi, type BackendCompanyRelation, type BackendSavedSearch } from '@/features/offres/savedApi';
import type { Job } from '@/shared/types';
import { AppPage, HeaderActions, useAppColumns } from '@/shared/layout';
import { isSignedIn } from '@/shared/session';
import { store } from '@/shared/storage';
import { backgroundSync } from '@/shared/sync';
import { colors, shadows } from '@/shared/theme/tokens';
import { Button, CompanyLogo, Grid, Icon, Logo, MatchBadge, TabBar, Text, cn, toast, typo, useBreakpoint, type IconName } from '@/shared/ui';

type Tab = 'offres' | 'entreprises' | 'recherches';
const go = (href: string) => router.push(href as Href);
const favArchived = () => store.get<string[]>('favArchived', []);

const safeJob = (id: string): Job =>
  (getCachedJob(id) as Job) ||
  ({
    id,
    title: 'Offre d’emploi',
    short: 'Offre',
    company: 'Entreprise partenaire',
    city: 'France',
    mode: 'Hybride',
    contract: 'CDI',
    salary: 'Selon profil',
    skills: ['Compétence'],
    match: 85,
  } as Job);

function FavoriteCard({ id, onMenu }: { id: string; onMenu: () => void }) {
  const j = safeJob(id);
  const c = { name: j.company, logo: (j as any).companyLogo };
  return (
    <View className="flex-1 rounded-[18px] border border-line bg-white p-3.5" style={{ boxShadow: shadows.card }}>
      <View className="flex-row gap-3">
        <CompanyLogo company={c} size={50} rounded="rounded-[12px]" />
        <View className="min-w-0 flex-1">
          <View className="flex-row items-start justify-between">
            <MatchBadge value={j.match} />
            <View className="-mr-1.5 -mt-1 flex-row items-center">
              <Pressable accessibilityRole="button" accessibilityLabel="Retirer des favoris" onPress={() => toggleSaved(j.id)} className="h-8 w-8 items-center justify-center">
                <Bookmark filled color={colors.brand.strong} />
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={`Actions pour ${j.short || j.title}`} onPress={onMenu} className="h-8 w-6 items-center justify-center">
                <Icon name="ellipsis-vertical" size={20} />
              </Pressable>
            </View>
          </View>
          <Text className="mt-1 font-display text-[15px] font-bold leading-tight">{j.short || j.title}</Text>
          <View className="mt-1 flex-row flex-wrap items-center gap-x-1.5">
            <Icon name="map-pin" size={14} color={colors.muted} />
            <Text className="text-[12px] text-muted">{j.city}</Text>
            <Text className="text-[12px] text-muted">•</Text>
            <Icon name="briefcase-business" size={14} color={colors.muted} />
            <Text className="text-[12px] text-muted">{j.mode}</Text>
          </View>
          <Text className={cn('mt-1 text-[12.5px]', !j.salary && 'text-muted')}>{j.salary || 'Salaire non indiqué'}</Text>
          <View className="mt-2">
            <SkillChips skills={j.skills.slice(0, 4)} max={4} className="h-[26px] bg-field px-3" textClassName="text-[11.5px]" />
          </View>
        </View>
      </View>
      <View className="mt-3 flex-row items-center justify-between border-t border-line pt-2.5">
        <Text className="text-[11px] text-muted">Enregistrée</Text>
        <Button variant="pill" className="h-8 px-3.5" textClassName="text-[12px]" right={<Icon name="arrow-right" size={14} strokeWidth={2.4} />} onPress={() => go(`/offre/${j.id}`)}>
          Voir l’offre
        </Button>
      </View>
    </View>
  );
}

function Card({ children }: { children: ReactNode }) {
  return (
    <View className="flex-1 flex-row items-center gap-3 rounded-[18px] border border-line bg-white p-3.5" style={{ boxShadow: shadows.card }}>
      {children}
    </View>
  );
}

function Empty({ icon, title, text }: { icon: IconName; title: string; text: string }) {
  return (
    <View className="items-center rounded-[18px] border border-dashed border-line px-6 py-10">
      <View className="h-14 w-14 items-center justify-center rounded-full bg-brand-soft">
        <Icon name={icon} size={24} />
      </View>
      <Text className="mt-3 text-center font-display text-[16px] font-bold">{title}</Text>
      <Text className="mt-1 text-center text-[13px] text-muted">{text}</Text>
      <Button variant="pill" className="mt-4" onPress={() => go('/rechercher')}>
        Explorer les offres
      </Button>
    </View>
  );
}

/** Phone header (md:hidden): logo, bell + messages (prototype headerActions) — kept fixed, like the home page (product choice). */
function PhoneHeader() {
  return (
    <View className="flex-row items-center justify-between bg-canvas px-5 pt-3">
      <Logo size="md" />
      <HeaderActions />
    </View>
  );
}

function MenuRow({ ic, label, onPress }: { ic: IconName; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className="h-12 flex-row items-center gap-3 rounded-[12px] px-3">
      <Icon name={ic} size={20} strokeWidth={2} />
      <Text className="text-[14px]">{label}</Text>
    </Pressable>
  );
}

function MenuSheet({
  id,
  archived,
  onClose,
  onShare,
  onCompare,
  onArchive,
}: {
  id: string;
  archived: boolean;
  onClose: () => void;
  onShare: () => void;
  onCompare: () => void;
  onArchive: () => void;
}) {
  const j = safeJob(id);
  return (
    <Sheet title={j.short || j.title} maxWidth={420} onClose={onClose}>
      <View className="mt-2">
        <MenuRow ic="share-2" label="Partager un lien" onPress={onShare} />
        <MenuRow ic="copy" label="Comparer avec d’autres" onPress={onCompare} />
        <MenuRow ic={archived ? 'rotate-ccw' : 'archive'} label={archived ? 'Désarchiver' : 'Archiver'} onPress={onArchive} />
      </View>
    </Sheet>
  );
}

function ComparePick({
  ids,
  sel,
  onToggle,
  onClose,
  onRun,
}: {
  ids: string[];
  sel: string[];
  onToggle: (id: string) => void;
  onClose: () => void;
  onRun: () => void;
}) {
  return (
    <Sheet title="Comparer des offres" maxWidth={520} onClose={onClose}>
      <Text className="mt-1 text-[12.5px] text-muted">Choisissez 2 à 3 offres ({sel.length}/3).</Text>
      <View className="mt-3 gap-1.5">
        {ids.map((id) => {
          const j = safeJob(id);
          const on = sel.includes(id);
          const full = !on && sel.length >= 3;
          return (
            <Pressable
              key={id}
              accessibilityRole="button"
              accessibilityState={{ selected: on, disabled: full }}
              disabled={full}
              onPress={() => onToggle(id)}
              className={cn('flex-row items-center gap-3 rounded-[12px] border p-2.5', on ? 'border-brand bg-brand-softer' : 'border-line', full && 'opacity-50')}
            >
              <CompanyLogo company={{ name: j.company, logo: (j as any).companyLogo }} size={36} />
              <View className="min-w-0 flex-1">
                <Text numberOfLines={1} className="text-[13.5px] font-semibold">
                  {j.short || j.title}
                </Text>
                <Text numberOfLines={1} className="text-[11.5px] text-muted">
                  {j.company}
                </Text>
              </View>
              <View className={cn('h-5 w-5 items-center justify-center rounded-full border-2', on ? 'border-brand bg-brand' : 'border-[#C9CED6]')}>
                {on ? <Icon name="check" size={12} strokeWidth={3} color={colors.ink} /> : null}
              </View>
            </Pressable>
          );
        })}
      </View>
      <Button className="mt-4" disabled={sel.length < 2} onPress={onRun}>
        Comparer ({sel.length})
      </Button>
    </Sheet>
  );
}

const COMPARE_ROWS: [string, (j: Job) => ReactNode][] = [
  ['Entreprise', (j) => <Text className="text-[12.5px]">{j.company}</Text>],
  ['Match', (j) => <Text className="text-[12.5px] font-bold text-brand-strong">{j.match} %</Text>],
  ['Contrat', (j) => <Text className="text-[12.5px]">{j.contract}</Text>],
  ['Lieu', (j) => <Text className="text-[12.5px]">{j.city}</Text>],
  ['Télétravail', (j) => <Text className="text-[12.5px]">{j.mode}</Text>],
  ['Salaire', (j) => <Text className="text-[12.5px]">{j.salary || 'Non indiqué'}</Text>],
  ['Compétences', (j) => <Text className="text-[12.5px]">{j.skills.slice(0, 5).join(', ')}</Text>],
];

function CompareTable({ ids, onClose }: { ids: string[]; onClose: () => void }) {
  const js = ids.map((id) => safeJob(id));
  const W = 136;
  return (
    <Sheet title="Comparaison" maxWidth={720} onClose={onClose}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mt-3">
        <View>
          <View className="flex-row border-b border-line pb-2">
            <View style={{ width: 92 }} />
            {js.map((j) => (
              <View key={j.id} style={{ width: W }} className="px-2">
                <Text numberOfLines={2} className="font-display text-[13px] font-bold leading-tight">
                  {j.short || j.title}
                </Text>
              </View>
            ))}
          </View>
          {COMPARE_ROWS.map(([label, fn]) => (
            <View key={label} className="flex-row border-b border-line py-2">
              <View style={{ width: 92 }} className="pr-2">
                <Text className="text-[12.5px] font-semibold text-muted">{label}</Text>
              </View>
              {js.map((j) => (
                <View key={j.id} style={{ width: W }} className="px-2">
                  {fn(j)}
                </View>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
      <View className="mt-4 flex-row gap-2">
        {js.map((j) => (
          <View key={j.id} className="flex-1">
            <Button
              variant="pill"
              className="h-9"
              textClassName="text-[12px]"
              right={<Icon name="arrow-right" size={14} strokeWidth={2.4} />}
              onPress={() => {
                onClose();
                go(`/offre/${j.id}`);
              }}
            >
              Voir
            </Button>
          </View>
        ))}
      </View>
    </Sheet>
  );
}

export function FavorisScreen() {
  const { md } = useAppColumns('app');
  const { lg } = useBreakpoint();
  const saved = useSavedIds();

  const [tab, setTab] = useState<Tab>(() => store.get<Tab>('favTab', 'offres'));
  const [followed, setFollowed] = useState<BackendCompanyRelation[]>([]);
  const [searches, setSearches] = useState<BackendSavedSearch[]>([]);

  useEffect(() => {
    syncSavedJobsFromBackend();
    if (isSignedIn()) {
      savedApi.getFollowedCompanies().then(setFollowed).catch(() => {});
      savedApi.getSavedSearches().then(setSearches).catch(() => {});
    }
  }, []);

  const unfollow = (rel: BackendCompanyRelation) => {
    setFollowed((prev) => prev.filter((r) => r.id !== rel.id));
    void backgroundSync(savedApi.unfollowCompany(rel.id), 'Entreprise suivie');
  };
  const deleteSearch = (s: BackendSavedSearch) => {
    setSearches((prev) => prev.filter((x) => x.id !== s.id));
    void backgroundSync(savedApi.deleteSavedSearch(s.id), 'Recherche enregistrée');
  };
  const runSavedSearch = (s: BackendSavedSearch) => {
    const q = typeof s.query === 'string' ? s.query : String((s.query as Record<string, unknown>)?.q || s.label);
    store.set('search', { q, contract: '', modes: [], city: '' });
    go('/rechercher');
  };
  // Menu ⋮ d'une offre (prototype p12) : partager / comparer 2 à 3 offres / archiver (+ vue « archivées »).
  const [archived, setArchived] = useState<string[]>(favArchived);
  const [favView, setFavView] = useState<'active' | 'archived'>('active');
  const [sheet, setSheet] = useState<{ kind: 'menu'; id: string } | { kind: 'pick' } | { kind: 'table' } | null>(null);
  const [compareSel, setCompareSel] = useState<string[]>([]);
  const activeFavs = saved.filter((id) => !archived.includes(id));
  const archivedFavs = saved.filter((id) => archived.includes(id));
  const counts: Record<Tab, number> = { offres: activeFavs.length, entreprises: followed.length, recherches: searches.length };
  const cols = lg ? 3 : md ? 2 : 1;
  const gap = md ? 16 : 12;

  const share = (id: string) => {
    setSheet(null);
    return shareJob(id, safeJob(id).title);
  };
  const toggleArchive = (id: string) => {
    const next = archived.includes(id) ? archived.filter((x) => x !== id) : [...archived, id];
    setArchived(store.set('favArchived', next));
    setSheet(null);
    toast(next.includes(id) ? 'Offre archivée.' : 'Offre désarchivée.', 'success');
  };
  const toggleCompare = (id: string) =>
    setCompareSel((sel) => (sel.includes(id) ? sel.filter((x) => x !== id) : sel.length < 3 ? [...sel, id] : sel));

  let panel: ReactNode;
  if (tab === 'offres') {
    if (favView === 'archived') {
      panel = (
        <>
          <Pressable
            accessibilityRole="button"
            onPress={() => setFavView('active')}
            className="mb-3 h-10 flex-row items-center justify-center gap-2 rounded-[12px] border border-line"
          >
            <Icon name="arrow-left" size={16} strokeWidth={2} />
            <Text className="text-[13px] font-medium">Retour aux favoris</Text>
          </Pressable>
          {archivedFavs.length ? (
            <Grid items={archivedFavs} cols={cols} gap={gap} render={(id) => <FavoriteCard id={id} onMenu={() => setSheet({ kind: 'menu', id })} />} />
          ) : (
            <Empty icon="archive" title="Aucune offre archivée" text="Archivez une offre depuis son menu ⋮ pour la ranger ici sans la perdre." />
          )}
        </>
      );
    } else if (activeFavs.length) {
      panel = (
        <>
          <Grid items={activeFavs} cols={cols} gap={gap} render={(id) => <FavoriteCard id={id} onMenu={() => setSheet({ kind: 'menu', id })} />} />
          {archivedFavs.length ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => setFavView('archived')}
              className="mt-3 h-10 flex-row items-center justify-center gap-2 rounded-[12px] border border-line"
            >
              <Icon name="archive" size={16} strokeWidth={2} />
              <Text className="text-[13px] font-medium text-muted">Voir les offres archivées ({archivedFavs.length})</Text>
            </Pressable>
          ) : null}
        </>
      );
    } else if (archivedFavs.length) {
      panel = (
        <Pressable
          accessibilityRole="button"
          onPress={() => setFavView('archived')}
          className="h-10 flex-row items-center justify-center gap-2 rounded-[12px] border border-line"
        >
          <Icon name="archive" size={16} strokeWidth={2} />
          <Text className="text-[13px] font-medium text-muted">Voir les offres archivées ({archivedFavs.length})</Text>
        </Pressable>
      );
    } else {
      panel = <Empty icon="bookmark" title="Aucune offre enregistrée" text="Touchez le marque-page d’une offre pour la retrouver ici. Comme un écureuil, mais pour les jobs." />;
    }
  } else if (tab === 'entreprises') {
    panel = followed.length ? (
      <Grid
        items={followed}
        cols={cols}
        gap={gap}
        render={(rel) => (
          <Card>
            <CompanyLogo company={{ name: rel.company_name }} size={50} rounded="rounded-[12px]" />
            <View className="min-w-0 flex-1">
              <Text className="font-display text-[15px] font-bold">{rel.company_name}</Text>
              <Text className="text-[12px] text-muted">Entreprise suivie</Text>
            </View>
            <Button variant="ghost" className="h-8 px-3" textClassName="text-[12px]" onPress={() => unfollow(rel)}>
              Ne plus suivre
            </Button>
          </Card>
        )}
      />
    ) : (
      <Empty icon="building-2" title="Aucune entreprise suivie" text="Suivez une entreprise depuis une offre pour être alerté de ses nouveaux postes." />
    );
  } else {
    panel = searches.length ? (
      <Grid
        items={searches}
        cols={cols}
        gap={gap}
        render={(s) => (
          <Card>
            <View className="h-11 w-11 items-center justify-center rounded-full bg-brand-soft">
              <Icon name="search" size={20} />
            </View>
            <View className="min-w-0 flex-1">
              <Text className="font-display text-[15px] font-bold">{s.label}</Text>
              {(s.new_count ?? 0) > 0 && (
                <Text className="mt-0.5 text-[11.5px] font-semibold text-success">{s.new_count} nouvelles offres</Text>
              )}
            </View>
            <View className="gap-1.5">
              <Button variant="pill" className="h-8 px-3" textClassName="text-[12px]" onPress={() => runSavedSearch(s)}>
                Voir
              </Button>
              <Pressable accessibilityRole="button" onPress={() => deleteSearch(s)}>
                <Text className="text-center text-[11.5px] text-muted">Supprimer</Text>
              </Pressable>
            </View>
          </Card>
        )}
      />
    ) : (
      <Empty icon="search" title="Aucune recherche enregistrée" text="Enregistrez une recherche pour ne plus taper la même chose tous les matins." />
    );
  }

  return (
    <AppPage header={md ? undefined : <PhoneHeader />} tabBar={<TabBar active="favoris" />} pb={20}>
      <View className={md ? '' : 'pt-4'}>
        <Text accessibilityRole="header" className={cn(typo.page, md && 'text-[30px]')}>
          Mes favoris
        </Text>
        <Text className="mt-1 text-[14px] leading-snug text-muted">Les offres que vous gardez sous le coude pour postuler plus tard.</Text>
        <View accessibilityRole="tablist" className={cn('mt-4 flex-row gap-2', md && 'max-w-[560px]')}>
          {(
            [
              ['offres', 'Offres'],
              ['entreprises', 'Entreprises'],
              ['recherches', 'Recherches'],
            ] as [Tab, string][]
          ).map(([id, label]) => {
            const on = id === tab;
            return (
              <Pressable
                key={id}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                onPress={() => setTab(store.set('favTab', id))}
                className={cn('h-[40px] flex-1 items-center justify-center rounded-full', on ? 'bg-brand' : 'bg-field')}
              >
                <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} className={cn('text-[13px]', on ? 'font-bold' : 'font-medium')}>
                  {label} ({counts[id]})
                </Text>
              </Pressable>
            );
          })}
        </View>
        <View className="mt-4">{panel}</View>
      </View>

      {sheet?.kind === 'menu' && (
        <MenuSheet
          id={sheet.id}
          archived={archived.includes(sheet.id)}
          onClose={() => setSheet(null)}
          onShare={() => share(sheet.id)}
          onCompare={() => {
            setCompareSel([sheet.id]);
            setSheet({ kind: 'pick' });
          }}
          onArchive={() => toggleArchive(sheet.id)}
        />
      )}
      {sheet?.kind === 'pick' && (
        <ComparePick
          ids={saved}
          sel={compareSel}
          onToggle={toggleCompare}
          onClose={() => setSheet(null)}
          onRun={() => setSheet({ kind: 'table' })}
        />
      )}
      {sheet?.kind === 'table' && <CompareTable ids={compareSel} onClose={() => setSheet(null)} />}
    </AppPage>
  );
}
