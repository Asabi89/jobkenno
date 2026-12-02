import { Image } from 'expo-image';
import { router, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, TextInput, View, type TextInputInstance } from 'react-native';

import { AppPage, ctaButton, ProfileAside, useAppColumns } from '@/shared/layout';
import { isSignedIn, requireAccount } from '@/shared/session';
import { store } from '@/shared/storage';
import { colors } from '@/shared/theme/tokens';
import {
  Button,
  Chip,
  cn,
  confirm,
  Icon,
  type IconName,
  inputStyle,
  Text,
  toast,
  TopBar,
  typo,
  useBreakpoint,
} from '@/shared/ui';

import { Sheet } from '../components/Sheet';
import { TipCard } from '../components/TipCard';
import { LEVEL_MAP, LEVEL_NAMES, profileApi, type BackendSkillDefinition } from '../api';

type SkillAnalysis = {
  profile_ready: boolean;
  jobs_considered: number;
  coverage: number | null;
  strengths: { label: string; count: number }[];
  gaps: { label: string; count: number }[];
};

type Tab = 'tech' | 'soft' | 'lang';
type Skill = [string, string, string?]; // [name, level, logo_url]

const LEVELS: [string, number][] = [
  ['Débutant', 30],
  ['Intermédiaire', 55],
  ['Avancé', 80],
  ['Expert', 100],
];
const TABS: [Tab, string, IconName][] = [
  ['tech', 'Compétences techniques', 'laptop'],
  ['soft', 'Transversales', 'users'],
  ['lang', 'Langues', 'globe'],
];
const INITIAL: Record<Tab, Skill[]> = {
  tech: [],
  soft: [],
  lang: [],
};
const POPULAR: Record<Tab, string[]> = {
  tech: ['React', 'Node.js', 'Python', 'Java', 'AWS', 'Docker', 'Kubernetes', 'SQL', 'TypeScript', 'Git'],
  soft: ['Leadership', 'Curiosité', 'Rigueur', 'Gestion du temps'],
  lang: ['Espagnol', 'Allemand', 'Arabe', 'Portugais'],
};

/** The candidate's skills of a tab: [name, level, logo_url?] normalized safely. */
export const skillsOf = (tab: Tab): Skill[] => {
  const raw = store.get<any[]>(`skills:${tab}`, INITIAL[tab]);
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item): Skill => {
      if (Array.isArray(item)) {
        const name = String(item[0] || '').trim();
        const level = String(item[1] || 'Intermédiaire');
        const logo = item[2] ? String(item[2]) : undefined;
        return [name, level, logo];
      }
      if (item && typeof item === 'object') {
        const name = String(item.name || item.title || '').trim();
        let level = 'Intermédiaire';
        if (typeof item.level === 'number') {
          level =
            LEVEL_NAMES[item.level] ||
            (item.level >= 4
              ? 'Expert'
              : item.level >= 3
              ? 'Avancé'
              : item.level >= 2
              ? 'Intermédiaire'
              : 'Débutant');
        } else if (typeof item.level === 'string' && item.level) {
          level = item.level;
        }
        return [name, level, item.logo_url || item.icon];
      }
      const name = String(item || '').trim();
      return [name, 'Intermédiaire', undefined];
    })
    .filter(([name]) => name.length > 0);
};

function SkillRow({
  skill: [name, level, logo_url],
  tab,
  onLevel,
  onRemove,
}: {
  skill: Skill;
  tab: Tab;
  onLevel: () => void;
  onRemove: () => void;
}) {
  const pct = (LEVELS.find((l) => l[0] === level) || LEVELS[0])[1];
  return (
    <View className="flex-row items-center gap-2.5 py-1.5">
      {logo_url ? (
        <Image
          source={{ uri: logo_url }}
          style={{ width: 24, height: 24 }}
          contentFit="contain"
          className="shrink-0 rounded-md"
        />
      ) : (
        <View className="h-6 w-6 items-center justify-center rounded-md bg-field">
          <Icon name={tab === 'lang' ? 'globe' : 'sparkles'} size={14} strokeWidth={2} />
        </View>
      )}
      <Text numberOfLines={1} className="min-w-0 flex-1 text-[13px] font-semibold">
        {name}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityHint="Changer le niveau"
        onPress={onLevel}
        style={{ width: 86 }}
      >
        <Text className="text-[11.5px] text-muted underline" style={{ textDecorationStyle: 'dotted' }}>
          {level}
        </Text>
      </Pressable>
      <View className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-field">
        <View className="h-full rounded-full bg-brand" style={{ width: `${pct}%` }} />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Retirer ${name}`}
        onPress={onRemove}
        className="h-6 w-6 items-center justify-center"
      >
        <Icon name="ellipsis-vertical" size={16} strokeWidth={2} />
      </Pressable>
    </View>
  );
}

export function CompetencesScreen() {
  const { lg } = useBreakpoint();
  const { md, bar } = useAppColumns('narrow');
  const [tab, setTab] = useState<Tab>(() => store.get<Tab>('skillsTab', 'tech'));
  const [mine, setMine] = useState(() => skillsOf(tab));
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState<BackendSkillDefinition[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [analysis, setAnalysis] = useState<SkillAnalysis | null>(null);
  const [analysing, setAnalysing] = useState(false);
  const input = useRef<TextInputInstance>(null);

  const runAnalysis = async () => {
    if (analysing) return;
    if (!isSignedIn()) return requireAccount('profil');
    setAnalysing(true);
    try {
      const res = await profileApi.getSkillAnalysis();
      setAnalysis(res);
    } catch {
      toast('Analyse indisponible pour le moment. Réessayez plus tard.', 'error');
    } finally {
      setAnalysing(false);
    }
  };
  const names = mine.map(([n]) => n.toLowerCase());
  const popular = POPULAR[tab].filter((p) => !names.includes(p.toLowerCase()));

  useEffect(() => {
    let active = true;
    profileApi
      .getSkills(tab)
      .then((backendSkills) => {
        if (!active) return;
        if (backendSkills && backendSkills.length > 0) {
          const mapped: Skill[] = backendSkills.map((s) => [
            s.name,
            LEVEL_NAMES[s.level] || 'Intermédiaire',
            s.logo_url || undefined,
          ]);
          setMine(mapped);
          store.set(`skills:${tab}`, mapped);
        }
      })
      .catch((err) => {
        console.log('[CompetencesScreen] Offline or guest mode, using cached skills:', err?.message);
      });
    return () => {
      active = false;
    };
  }, [tab]);

  // Suggestions serveur en temps réel dès que l'utilisateur tape
  useEffect(() => {
    const q = query.trim();
    let active = true;
    // setState via microtâche / timer : aucun appel synchrone dans le corps de l'effet (react-hooks/set-state-in-effect).
    if (!q) {
      Promise.resolve().then(() => {
        if (active) {
          setSuggestions([]);
          setIsSearching(false);
        }
      });
      return () => {
        active = false;
      };
    }
    const timer = setTimeout(() => {
      if (active) setIsSearching(true);
      profileApi
        .searchSkills(q, tab)
        .then((items) => {
          if (active) setSuggestions(items);
        })
        .catch(() => {
          if (active) setSuggestions([]);
        })
        .finally(() => {
          if (active) setIsSearching(false);
        });
    }, 150);

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query, tab]);

  const save = (list: Skill[]) => setMine(store.set(`skills:${tab}`, list));
  const switchTab = (t: Tab) => {
    setTab(store.set('skillsTab', t));
    setMine(skillsOf(t));
    setQuery('');
    setSuggestions([]);
  };
  const add = async (name: string, logo_url?: string | null) => {
    const clean = name.trim();
    if (!clean) return;
    if (mine.some(([n]) => n.toLowerCase() === clean.toLowerCase()))
      return toast(`${clean} est déjà dans votre liste.`, 'warning');
    save([...mine, [clean, 'Débutant', logo_url || undefined]]);
    setQuery('');
    setSuggestions([]);
    toast(`${clean} ajouté. Touchez le niveau pour l’ajuster.`, 'success');
    try {
      await profileApi.addSkill(clean, tab, LEVEL_MAP['Débutant']);
    } catch (err) {
      console.warn('[CompetencesScreen] Error saving skill to backend:', err);
    }
  };
  const cycle = async (name: string) => {
    const current = mine.find(([n]) => n === name);
    if (!current) return;
    const nextLvl = LEVELS[(LEVELS.findIndex((x) => x[0] === current[1]) + 1) % LEVELS.length][0];
    save(
      mine.map(([n, l, logo]) =>
        n === name ? [n, nextLvl, logo] : [n, l, logo],
      ),
    );
    try {
      const list = await profileApi.getSkills(tab);
      const existing = list.find((s) => s.name.toLowerCase() === name.toLowerCase());
      if (existing) {
        await profileApi.updateSkill(existing.id, { level: LEVEL_MAP[nextLvl] });
      }
    } catch (err) {
      console.warn('[CompetencesScreen] Error updating skill level on backend:', err);
    }
  };
  const remove = async (name: string) => {
    const ok = await confirm({
      icon: 'trash-2',
      title: `Retirer ${name} ?`,
      message: 'Cette compétence sera retirée de votre profil.',
      cancelLabel: 'Continuer',
      confirmLabel: 'Retirer',
    });
    if (ok) {
      save(mine.filter(([n]) => n !== name));
      try {
        const list = await profileApi.getSkills(tab);
        const existing = list.find((s) => s.name.toLowerCase() === name.toLowerCase());
        if (existing) {
          await profileApi.deleteSkill(existing.id);
        }
      } catch (err) {
        console.warn('[CompetencesScreen] Error deleting skill from backend:', err);
      }
    }
  };

  return (
    <AppPage
      aside={<ProfileAside />}
      width="narrow"
      header={
        <View style={{ paddingHorizontal: bar }}>
          <TopBar crumbs={[['Accueil', '/accueil'], ['Mon profil', '/profil'], ['Compétences']]} backTo="/profil" />
        </View>
      }
      bottom={
        <Button
          className={ctaButton(md)}
          onPress={() => router.push('/profil/preferences' as Href)}
        >
          Étape suivante : Préférences de carrière →
        </Button>
      }
    >
      <Text accessibilityRole="header" className={`${typo.page} text-[27px]`}>
        Compétences
      </Text>
      <Text className="mt-1 text-[13.5px] leading-snug text-muted">
        Plus vous en ajoutez, plus les recommandations tombent juste.
      </Text>
      <TipCard
        className="mt-4"
        icon="sparkles"
        title="Améliorez vos recommandations"
        text="Chaque compétence ajoutée affine votre matching."
        action="Suggérer"
        left={<Icon name="sparkles" size={14} strokeWidth={2} />}
        onPress={() => toast('D’après vos offres favorites : Azure, Docker et Kubernetes reviennent souvent.')}
      />

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        accessibilityRole="tablist"
        className="-mx-5 mt-4"
        contentContainerClassName="gap-2 px-5"
      >
        {TABS.map(([id, label, ic]) => {
          const on = id === tab;
          return (
            <Pressable
              key={id}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              onPress={() => switchTab(id)}
              className={cn(
                'h-9 shrink-0 flex-row items-center gap-1.5 rounded-full border px-3',
                on ? 'border-brand bg-brand' : 'border-line bg-white',
              )}
            >
              <Icon name={ic} size={16} strokeWidth={2} />
              <Text className={cn('text-[12px]', on && 'font-semibold')}>{label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <Text accessibilityRole="header" className={`mt-5 ${typo.section}`}>
        Ajouter une compétence
      </Text>
      <View className="mt-2 h-[44px] flex-row items-center gap-2.5 rounded-full bg-field px-4">
        <Icon name="search" size={17} strokeWidth={2} color={colors.muted} />
        <TextInput
          ref={input}
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={() => (add(query), setQuery(''))}
          returnKeyType="done"
          placeholder="Rechercher une compétence (ex : React, Python, AWS…)"
          placeholderTextColor={colors.faint}
          accessibilityLabel="Ajouter une compétence"
          className="h-full min-w-0 flex-1 text-[13px] text-ink"
          style={inputStyle()}
        />
        {isSearching ? (
          <ActivityIndicator size="small" color={colors.brand.strong} />
        ) : query ? (
          <Pressable onPress={() => { setQuery(''); setSuggestions([]); }} className="p-1">
            <Icon name="x" size={16} strokeWidth={2.4} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>

      {/* Popover Suggestions serveur en direct */}
      {suggestions.length > 0 && query.trim().length > 0 ? (
        <View className="mt-2 overflow-hidden rounded-[16px] border border-line bg-white shadow-sm">
          <View className="flex-row items-center justify-between border-b border-line bg-field/60 px-3.5 py-2">
            <Text className="text-[11.5px] font-semibold text-ink">
              Suggestions du serveur ({suggestions.length})
            </Text>
            <Text className="text-[11px] text-muted">Hébergé en local</Text>
          </View>
          <ScrollView style={{ maxHeight: 250 }} nestedScrollEnabled showsVerticalScrollIndicator={false}>
            {suggestions.map((item) => {
              const already = names.includes(item.name.toLowerCase());
              return (
                <Pressable
                  key={item.id}
                  onPress={() => !already && add(item.name, item.logo_url)}
                  className={cn(
                    'flex-row items-center justify-between border-b border-line/50 px-3.5 py-2.5 active:bg-field',
                    already && 'opacity-60',
                  )}
                >
                  <View className="min-w-0 flex-1 flex-row items-center gap-2.5">
                    {item.logo_url ? (
                      <Image
                        source={{ uri: item.logo_url }}
                        style={{ width: 24, height: 24 }}
                        contentFit="contain"
                        className="shrink-0 rounded-md"
                      />
                    ) : (
                      <View className="h-6 w-6 items-center justify-center rounded-md bg-field">
                        <Icon name={item.tab === 'lang' ? 'globe' : 'sparkles'} size={14} strokeWidth={2} />
                      </View>
                    )}
                    <View className="min-w-0 flex-1">
                      <Text numberOfLines={1} className="text-[13px] font-semibold text-ink">
                        {item.name}
                      </Text>
                      {item.category ? (
                        <Text numberOfLines={1} className="text-[11px] text-muted">
                          {item.category}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                  {already ? (
                    <View className="flex-row items-center gap-1 rounded-full bg-[#EBF7EF] px-2.5 py-1">
                      <Icon name="check" size={12} strokeWidth={2.4} color="#22A04B" />
                      <Text className="text-[11px] font-semibold text-[#22A04B]">Ajouté</Text>
                    </View>
                  ) : (
                    <View className="flex-row items-center gap-1 rounded-full bg-brand px-2.5 py-1">
                      <Icon name="plus" size={12} strokeWidth={2.4} color="#08121A" />
                      <Text className="text-[11.5px] font-semibold text-ink">Ajouter</Text>
                    </View>
                  )}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      <View className="mt-4 flex-row items-center justify-between">
        <Text accessibilityRole="header" className={typo.section}>
          Populaires
        </Text>
        <Text className="text-[12px] text-muted">Touchez pour ajouter</Text>
      </View>
      <View className="mt-2 flex-row flex-wrap gap-1.5">
        {popular.length ? (
          popular.map((p) => (
            <Chip
              key={p}
              outline
              className="h-[30px] px-2.5"
              textClassName="text-[12px]"
              left={<Icon name="plus" size={14} strokeWidth={2.4} />}
              onPress={() => add(p)}
            >
              {p}
            </Chip>
          ))
        ) : (
          <Text className="text-[12px] text-muted">Vous les avez toutes. Impressionnant.</Text>
        )}
      </View>

      <Text accessibilityRole="header" className={`mt-5 ${typo.section}`}>
        Mes compétences ({mine.length})
      </Text>
      {/* Desktop: 2 columns of skills instead of long stretched rows. */}
      <View
        className={cn(
          'mt-2 rounded-[16px] border border-line bg-white px-3.5 py-1.5',
          lg && 'flex-row flex-wrap px-5 py-3',
        )}
        style={lg ? { columnGap: 32 } : undefined}
      >
        {mine.length ? (
          mine.map((s) => (
            <View key={s[0]} style={lg ? { width: '47%', flexGrow: 1 } : undefined}>
              <SkillRow skill={s} tab={tab} onLevel={() => cycle(s[0])} onRemove={() => remove(s[0])} />
            </View>
          ))
        ) : (
          <Text className="py-4 text-center text-[13px] text-muted">Aucune compétence pour l’instant.</Text>
        )}
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={() => input.current?.focus()}
        className="mt-3 h-11 w-full flex-row items-center justify-center gap-1.5 rounded-[14px] border-[1.5px] border-dashed border-brand"
      >
        <Icon name="plus" size={16} strokeWidth={2.4} color={colors.brand.strong} />
        <Text className="text-[13.5px] font-semibold text-brand-strong">Ajouter une compétence</Text>
      </Pressable>
      <TipCard
        className="mt-3"
        tone="info"
        icon="clipboard-check"
        title="Évaluation de mes compétences"
        text="Comparez vos compétences aux offres que vous visez."
        action={analysing ? 'Analyse…' : 'Analyser'}
        right={analysing ? <ActivityIndicator size="small" color={colors.brand.strong} /> : <Icon name="arrow-right" size={14} strokeWidth={2.4} />}
        onPress={runAnalysis}
      />

      {analysis && (
        <Sheet title="Analyse de mes compétences" maxWidth={460} onClose={() => setAnalysis(null)}>
          {!analysis.profile_ready ? (
            <Text className="mt-2 text-[13.5px] leading-relaxed text-muted">
              Renseignez vos métiers visés et quelques compétences pour que l’analyse puisse comparer votre profil aux
              offres correspondantes.
            </Text>
          ) : analysis.jobs_considered === 0 ? (
            <Text className="mt-2 text-[13.5px] leading-relaxed text-muted">
              Aucune offre ne correspond encore à vos critères : l’analyse sera disponible dès que des offres visées
              seront publiées.
            </Text>
          ) : (
            <View className="mt-1">
              {analysis.coverage !== null && (
                <View className="mb-3 rounded-[14px] bg-brand-softer p-3.5">
                  <Text className="text-[28px] font-black text-brand-strong">{analysis.coverage}%</Text>
                  <Text className="text-[12.5px] leading-snug text-muted">
                    des compétences recherchées dans les {analysis.jobs_considered} offres que vous visez sont déjà dans
                    votre profil.
                  </Text>
                </View>
              )}
              {analysis.strengths.length > 0 && (
                <>
                  <Text className="mb-1.5 text-[13px] font-bold">Vos points forts recherchés</Text>
                  <View className="mb-3 flex-row flex-wrap gap-1.5">
                    {analysis.strengths.map((sk) => (
                      <View key={sk.label} className="h-[30px] flex-row items-center gap-1.5 rounded-full bg-success-soft px-3">
                        <Icon name="check" size={13} strokeWidth={2.6} color={colors.success.DEFAULT} />
                        <Text className="text-[12px] font-medium">{sk.label}</Text>
                        <Text className="text-[11px] text-muted">{sk.count}</Text>
                      </View>
                    ))}
                  </View>
                </>
              )}
              {analysis.gaps.length > 0 ? (
                <>
                  <Text className="mb-1.5 text-[13px] font-bold">Compétences à muscler</Text>
                  <Text className="mb-2 text-[11.5px] leading-snug text-muted">
                    Fréquemment demandées par les offres visées, absentes de votre profil. Le chiffre indique le nombre
                    d’offres concernées.
                  </Text>
                  <View className="flex-row flex-wrap gap-1.5">
                    {analysis.gaps.map((sk) => (
                      <View key={sk.label} className="h-[30px] flex-row items-center gap-1.5 rounded-full bg-field px-3">
                        <Icon name="plus" size={13} strokeWidth={2.6} color={colors.brand.strong} />
                        <Text className="text-[12px] font-medium">{sk.label}</Text>
                        <Text className="text-[11px] text-muted">{sk.count}</Text>
                      </View>
                    ))}
                  </View>
                </>
              ) : (
                analysis.strengths.length > 0 && (
                  <Text className="text-[13px] leading-relaxed text-muted">
                    Beau profil : vous couvrez les compétences clés des offres que vous visez.
                  </Text>
                )
              )}
            </View>
          )}
        </Sheet>
      )}
    </AppPage>
  );
}
