/** Mockup #9 — Onboarding 3/6 : votre CV et compétences, import ou saisie manuelle (prototype p09-cv-competences.js).
 * Compétences servies par le backend (`/catalog/skills/`) : recherche plein texte + populaires par type.
 * Les sélections sont stockées en `{id,name,kind}` pour une synchronisation fidèle du profil. */
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, TextInput, View } from 'react-native';

import { store } from '@/shared/storage';
import { colors } from '@/shared/theme/tokens';
import { Button, CheckDot, DividerLabel, Icon, Text, cn, inputStyle, toast, type IconName } from '@/shared/ui';

import { catalogApi, type CatalogSkill } from '../catalog';
import { Blob } from '../components/Art';
import { Grid } from '../components/Grid';
import { OnboardingLayout, go, useBareColumns } from '../components/OnboardingLayout';
import { SkillLogo } from '../components/SkillLogo';

// `skills` est un état PARTAGÉ entre écrans : une liste de NOMS (string[]) lue par le matching (offres),
// l'expérience et la synchro profil. On conserve ce contrat et on mémorise le type à part (`skillKinds`).
const KEY = 'skills';
const KINDS_KEY = 'skillKinds';

// Onglets = types de compétence du backend (enum stable `skill_kinds`), dans l'ordre le plus parlant.
const TABS: [string, string][] = [
  ['tech', 'Technique'],
  ['tool', 'Outils'],
  ['business', 'Métier'],
  ['soft', 'Savoir-être'],
  ['language', 'Langues'],
];
// Pictogrammes par type pour les compétences sans logo.
const KIND_ART: Record<string, { icon: IconName; color: string; tint: string }> = {
  tech: { icon: 'cpu', color: '#2F6FE4', tint: '#E8F0FE' },
  tool: { icon: 'settings', color: '#6D4CD8', tint: '#EFEAFD' },
  business: { icon: 'briefcase-business', color: '#F26B1D', tint: '#FEEDE2' },
  soft: { icon: 'sparkles', color: '#16A34A', tint: '#E4F7EA' },
  language: { icon: 'book-open', color: '#E5487A', tint: '#FDE9F0' },
};
const FALLBACK_ART = { icon: 'sparkles' as IconName, color: '#B8860B', tint: '#FFF4CC' };

function SkillTile({ s, on, onPress }: { s: CatalogSkill; on: boolean; onPress: () => void }) {
  const art = KIND_ART[s.kind] || FALLBACK_ART;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      className={cn('min-h-[64px] items-center justify-center gap-1 rounded-[12px] px-1.5 py-2', on ? 'border-[1.5px] border-brand bg-brand-softer' : 'border border-line bg-white')}
    >
      <View className="absolute right-1.5 top-1.5" style={{ transform: [{ scale: 0.82 }] }}>
        <CheckDot on={on} />
      </View>
      <Blob size={30} color={art.tint}>
        <SkillLogo
          url={s.logo_url}
          size={20}
          fallback={<Icon name={art.icon} size={17} strokeWidth={2.3} color={art.color} />}
        />
      </Blob>
      <Text numberOfLines={2} className="max-w-full text-center text-[10.5px] font-semibold leading-tight">
        {s.name}
      </Text>
    </Pressable>
  );
}

export function CvScreen() {
  const { md } = useBareColumns();
  const [picked, setPicked] = useState<string[]>(() => store.get<string[]>(KEY, []));
  const [tab, setTab] = useState<string>(() => store.get<string>('skillTab', 'tech'));
  const [q, setQ] = useState('');
  const query = q.trim();
  const [items, setItems] = useState<CatalogSkill[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  // Recherche plein texte (q ≥ 2) tous types confondus, sinon populaires de l'onglet courant. Débattu + différé
  // en microtâche/timer : aucun setState synchrone dans le corps de l'effet (react-hooks/set-state-in-effect).
  useEffect(() => {
    let active = true;
    const searching = query.length >= 2;
    const run = async () => {
      if (!active) return;
      setLoading(true);
      setError(false);
      try {
        const list = await catalogApi.searchSkills(searching ? query : '', searching ? undefined : tab, 24);
        if (active) setItems(list);
      } catch {
        if (active) setError(true);
      } finally {
        if (active) setLoading(false);
      }
    };
    const timer = setTimeout(run, searching ? 220 : 0);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [tab, query, reloadKey]);

  const toggle = (s: CatalogSkill) => {
    setPicked(store.toggleInList(KEY, s.name, []));
    const kinds = store.get<Record<string, string>>(KINDS_KEY, {});
    if (kinds[s.name] !== s.kind) store.set(KINDS_KEY, { ...kinds, [s.name]: s.kind });
  };

  return (
    <OnboardingLayout
      step={3}
      black="Votre CV et"
      yellow="compétences"
      titleSize={29}
      subtitle="Importez votre CV ou cochez vos compétences. Plus on en sait, mieux on vise."
      onNext={() => {
        if (store.get<string[]>(KEY, []).length || store.get('cvImported', null)) return true;
        toast('Une compétence au moins, ou votre CV. On n’est pas devins.', 'warning');
        return false;
      }}
    >
      <View className="mt-4 rounded-[16px] bg-brand-softer p-3">
        <View className="flex-row items-center gap-3 rounded-[12px] border border-dashed border-[#F1D98A] p-3">
          <View className="h-10 w-10 items-center justify-center">
            <Icon name="file-text" size={32} strokeWidth={1.6} />
            <View className="absolute -bottom-0.5 -right-0.5 h-4 w-4 items-center justify-center rounded-full bg-brand">
              <Icon name="arrow-up" size={12} strokeWidth={3} />
            </View>
          </View>
          <View className="min-w-0 flex-1">
            <Text className="text-[13px] font-bold">Importer votre CV</Text>
            <Text className="text-[10.5px] text-muted">PDF, DOCX ou TXT · 5 Mo max</Text>
          </View>
          <Button variant="pill" className="h-9 px-3.5" textClassName="text-[12.5px]" left={<Icon name="upload" size={16} strokeWidth={2.4} />} onPress={() => go('/onboarding/import-cv')}>
            Importer
          </Button>
        </View>
      </View>
      <DividerLabel className="my-3">ou</DividerLabel>
      <Text accessibilityRole="header" className="text-[15px] font-bold">
        Ajoutez vos compétences à la main
      </Text>
      <View className="mt-3 h-[42px] flex-row items-center gap-2.5 rounded-full bg-field px-4">
        <Icon name="search" size={17} color={colors.muted} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Rechercher une compétence (ex : React, Python…)"
          placeholderTextColor={colors.faint}
          accessibilityLabel="Rechercher une compétence"
          className="h-full flex-1 text-[13px] text-ink"
          style={inputStyle()}
        />
        {loading && <ActivityIndicator size="small" color={colors.muted} />}
      </View>
      {query.length < 2 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} className={md ? 'mt-3' : '-mx-5 mt-3'} contentContainerClassName={md ? 'gap-2' : 'gap-2 px-5'}>
          {TABS.map(([k, label]) => {
            const on = k === tab;
            return (
              <Pressable
                key={k}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                onPress={() => setTab(store.set('skillTab', k))}
                className={cn('h-[30px] shrink-0 flex-row items-center rounded-full border px-3', on ? 'border-brand bg-brand' : 'border-transparent bg-field')}
              >
                <Text className={cn('text-[12px]', on ? 'font-semibold' : 'font-medium')}>{label}</Text>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
      {error ? (
        <View className="mt-4 items-center rounded-[16px] border border-dashed border-line p-6">
          <Text className="font-display text-[15px] font-bold">Impossible de charger les compétences</Text>
          <Text className="mt-1 text-center text-[12.5px] text-muted">Vérifiez votre connexion, puis réessayez.</Text>
          <Pressable accessibilityRole="button" onPress={() => setReloadKey((k) => k + 1)} className="mt-3 rounded-full bg-brand px-4 py-2">
            <Text className="text-[13px] font-semibold">Réessayer</Text>
          </Pressable>
        </View>
      ) : loading && items.length === 0 ? (
        <View className="items-center justify-center py-12">
          <ActivityIndicator size="large" color={colors.brand.DEFAULT} />
          <Text className="mt-3 text-[13px] text-muted">Chargement des compétences…</Text>
        </View>
      ) : items.length === 0 ? (
        <Text className="mt-6 text-center text-[13.5px] text-muted">Aucune compétence ne correspond. Essayez un autre mot.</Text>
      ) : (
        <Grid className="mt-3" items={items} cols={3} gap={8} render={(s) => <SkillTile s={s} on={picked.includes(s.name)} onPress={() => toggle(s)} />} />
      )}
    </OnboardingLayout>
  );
}
