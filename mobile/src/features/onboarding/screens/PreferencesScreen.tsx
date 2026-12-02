/** Mockup #13 — Onboarding 5/6 : où et comment souhaitez-vous travailler ? (prototype p13-ou-comment.js) */
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, TextInput, View } from 'react-native';

import { profileApi } from '@/features/profil/api';
import { apiClient } from '@/shared/api/client';
import { useCountries } from '@/shared/api/countries';
import { store } from '@/shared/storage';
import { backgroundSync } from '@/shared/sync';
import { colors, shadows } from '@/shared/theme/tokens';
import { Button, CheckDot, Icon, SelectField, Text, Toggle, cn, inputStyle, toast, type IconName } from '@/shared/ui';

import { Grid } from '../components/Grid';
import { OnboardingLayout } from '../components/OnboardingLayout';
import { InlineDatePicker, frDate, openDatePicker } from '../components/pickDate';

const CITIES = [
  'Paris, Île-de-France',
  'Lyon, Auvergne-Rhône-Alpes',
  'Marseille, Provence-Alpes-Côte d’Azur',
  'Rennes, Bretagne',
  'Lille, Hauts-de-France',
  'Bordeaux, Nouvelle-Aquitaine',
  'Toulouse, Occitanie',
  'Nantes, Pays de la Loire',
  'Strasbourg, Grand Est',
  'Montpellier, Occitanie',
  'Nice, Provence-Alpes-Côte d’Azur',
  'Grenoble, Auvergne-Rhône-Alpes',
  'Rouen, Normandie',
  'Toulon, Provence-Alpes-Côte d’Azur',
  'Angers, Pays de la Loire',
  'Dijon, Bourgogne-Franche-Comté',
  'Brest, Bretagne',
  'Le Mans, Pays de la Loire',
  'Amiens, Hauts-de-France',
  'Clermont-Ferrand, Auvergne-Rhône-Alpes',
  'Tours, Centre-Val de Loire',
  'Orléans, Centre-Val de Loire',
  'Metz, Grand Est',
  'Nancy, Grand Est',
  'Reims, Grand Est',
  'Caen, Normandie',
  'Saint-Étienne, Auvergne-Rhône-Alpes',
  'Limoges, Nouvelle-Aquitaine',
  'Annecy, Auvergne-Rhône-Alpes',
  'La Rochelle, Nouvelle-Aquitaine',
  'Pau, Nouvelle-Aquitaine',
  'Poitiers, Nouvelle-Aquitaine',
  'Besançon, Bourgogne-Franche-Comté',
  'Perpignan, Occitanie',
  'Avignon, Provence-Alpes-Côte d’Azur',
  'Versailles, Île-de-France',
  'Nanterre, Île-de-France',
  'Boulogne-Billancourt, Île-de-France',
  'Saint-Denis, Île-de-France',
  'Créteil, Île-de-France',
  'Cergy, Île-de-France',
  'Évry-Courcouronnes, Île-de-France',
  'Bruxelles, Belgique',
  'Genève, Suisse',
  'Lausanne, Suisse',
  'Luxembourg, Luxembourg',
  'Montréal, Canada',
  'Québec, Canada',
  'Cotonou, Bénin',
  'Dakar, Sénégal',
  'Abidjan, Côte d’Ivoire',
  'Casablanca, Maroc',
  'Rabat, Maroc',
  'Tunis, Tunisie',
  'Douala, Cameroun',
  'Lomé, Togo',
];
const RADII = [10, 25, 50, 100];

type Opt = [string, string, IconName, string];
const MODES: Opt[] = [
  ['onsite', 'Sur site', 'house', '#E8A800'],
  ['remote', 'Télétravail', 'laptop', '#2F6FE4'],
  ['hybrid', 'Hybride', 'building-2', '#16A34A'],
];
const AVAIL: Opt[] = [
  ['now', 'Dès que possible', 'zap', '#E8A800'],
  ['soon', 'Dans 1 à 3 mois', 'calendar-days', '#2F6FE4'],
  ['date', 'À partir de', 'calendar-check', '#E5484D'],
];
const CONTRACTS: Opt[] = [
  ['alternance', 'Alternance', 'graduation-cap', '#E8A800'],
  ['stage', 'Stage', 'briefcase-business', '#2F6FE4'],
  ['cdi', 'CDI', 'file-text', '#16A34A'],
  ['cdd', 'CDD', 'file-text', '#E5484D'],
  ['freelance', 'Freelance', 'laptop', '#7C4DDB'],
  ['temporaire', 'Intérim', 'clock', '#F26B1D'],
];

function Option({ opt: [, label, icon, color], on, sub, onPress }: { opt: Opt; on: boolean; sub?: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      className={cn('h-[62px] items-center justify-center gap-1 rounded-[12px] px-1', on ? 'border-[1.5px] border-brand bg-brand-softer' : 'border border-line bg-white')}
    >
      <View className="absolute right-1.5 top-1.5" style={{ transform: [{ scale: 0.75 }] }}>
        <CheckDot on={on} />
      </View>
      <Icon name={icon} size={22} strokeWidth={1.9} color={color} />
      <Text className="text-center text-[11px] font-semibold leading-tight">
        {label}
        {sub ? (
          <>
            {'\n'}
            <Text className="text-[11px] font-normal leading-tight text-muted">{sub}</Text>
          </>
        ) : null}
      </Text>
    </Pressable>
  );
}

function Section({ icon, title, right }: { icon: IconName; title: string; right?: ReactNode }) {
  return (
    <View className="mb-2 mt-5 flex-row items-center justify-between">
      <View className="flex-row items-center gap-2">
        <Icon name={icon} size={20} />
        <Text accessibilityRole="header" className="text-[14px] font-bold">
          {title}
        </Text>
      </View>
      {right}
    </View>
  );
}

const read = () => ({
  city: store.get('city', ''),
  radius: store.get('radius', 50),
  modes: store.get<string[]>('workModes', []),
  avail: store.get('availability', ''),
  date: store.get('availableFrom', ''),
  contracts: store.get<string[]>('contracts', []),
  mobile: store.get('mobile', true),
  allContracts: store.get('allContracts', false),
});

export function PreferencesScreen() {
  const [s, setS] = useState(read);
  const [country, setCountry] = useState(() => store.get<string>('onboardingCountry', 'FR'));
  const countries = useCountries();
  const [q, setQ] = useState('');
  const [remoteLocations, setRemoteLocations] = useState<{ label: string; insee?: string; google?: boolean }[]>([]);
  const [searchingLoc, setSearchingLoc] = useState(false);
  const [iosPicker, setIosPicker] = useState(false);
  // Every change goes through the store, then the screen re-reads it (prototype paint(), which also empties the city search).
  const update = (fn: () => void) => (fn(), setS(read()), setQ(''));
  const pickDate = (iso: string) => update(() => store.set('availableFrom', iso));
  const query = q.trim().toLowerCase();

  // Recherche géolocalisée temps réel (Catalogue + Geocoder mondial Photon/Google-style)
  useEffect(() => {
    const trimmed = q.trim();
    let active = true;
    // setState via microtâche / timer : aucun appel synchrone dans le corps de l'effet (react-hooks/set-state-in-effect).
    if (trimmed.length < 2) {
      Promise.resolve().then(() => {
        if (active) {
          setRemoteLocations([]);
          setSearchingLoc(false);
        }
      });
      return () => {
        active = false;
      };
    }
    const timer = setTimeout(async () => {
      if (active) setSearchingLoc(true);
      const results: { label: string; insee?: string; google?: boolean }[] = [];
      const seen = new Set<string>();
      const push = (label: string, insee?: string, google?: boolean) => {
        const k = label.toLowerCase();
        if (!seen.has(k)) {
          seen.add(k);
          results.push({ label, insee, google });
        }
      };
      try {
        const catRes = country === 'FR'
          ? await apiClient.get<{ name: string; department?: string; insee: string }[]>('/catalog/cities/', { q: trimmed }, { auth: false })
          : [];
        if (Array.isArray(catRes)) {
          for (const c of catRes) {
            if (c?.name) {
              push(`${c.name}${c.department ? ` (${c.department})` : ''}, France`, c.insee);
            }
          }
        }
      } catch {}
      try {
        const predictions = await apiClient.get<{ label: string }[]>('/catalog/cities/suggestions/', { q: trimmed, country });
        for (const item of predictions) push(item.label, undefined, true);
      } catch {}
      if (active) {
        setRemoteLocations(results);
        setSearchingLoc(false);
      }
    }, 220);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [q, country]);

  const localHits = query && country === 'FR'
    ? CITIES.filter((c) => c.toLowerCase().includes(query)).map((label) => ({ label, insee: undefined }))
    : [];
  const hitsMap = new Map<string, { label: string; insee?: string; google?: boolean }>();
  for (const item of [...remoteLocations, ...localHits]) {
    const k = item.label.toLowerCase();
    if (!hitsMap.has(k)) hitsMap.set(k, item);
  }
  const hits = Array.from(hitsMap.values()).slice(0, 10);

  return (
    <OnboardingLayout
      step={5}
      black="Où et comment"
      yellow="souhaitez-vous travailler ?"
      titleSize={27}
      subtitle="Indiquez où et comment vous voulez bosser. Le canapé compte comme « télétravail »."
      onNext={async () => {
        const now = read();
        if (!now.modes.length) return toast('Choisissez au moins un mode de travail.', 'warning'), false;
        if (!now.contracts.length) return toast('Choisissez au moins un type de contrat.', 'warning'), false;
        if (now.avail === 'date' && !now.date) return toast('Indiquez la date à partir de laquelle vous êtes dispo.', 'warning'), false;

        // Synchroniser les préférences et compétences avec le backend pour un matching personnalisé réel
        const contractMap: Record<string, string> = {
          alternance: 'apprenticeship',
          stage: 'internship',
          cdi: 'cdi',
          cdd: 'cdd',
          freelance: 'freelance',
          temporaire: 'interim',
        };
        const backendContracts = now.contracts.map((c) => contractMap[c] || c).filter(Boolean);
        const cityInsee = store.get<string | null>('cityInsee', null);
        const payload: any = {
          work_modes: now.modes,
          contract_types: backendContracts,
          radius_km: now.radius,
          mobility: now.mobile ? 'radius' : 'city',
          country,
          city: cityInsee,
          city_text: cityInsee ? '' : now.city,
        };
        // Référentiels choisis à l'onboarding (codes backend) : objectifs, domaines et métiers ROME.
        const objectives = store.get<string[]>('objectives', []);
        const domains = store.get<string[]>('domains', []);
        const occupations = store.get<{ code: string; label: string }[]>('occupations', []).map((o) => o.code);
        if (objectives.length) payload.objectives = objectives;
        if (domains.length) payload.domains = domains;
        if (occupations.length) payload.occupations = occupations;
        try {
          await profileApi.updatePreferences(payload);
        } catch {
          toast('Impossible d’enregistrer vos préférences. Réessayez.', 'error');
          return false;
        }
        // Compétences choisies à l'onboarding (noms partagés) ; le type réel vient de la carte `skillKinds`.
        const savedSkills = store.get<string[]>('skills', []);
        const skillKinds = store.get<Record<string, string>>('skillKinds', {});
        try {
          for (const name of new Set(savedSkills.filter(Boolean))) {
            await profileApi.ensureSkill({ name, kind: skillKinds[name] || 'tech', level: 3 });
          }
        } catch {
          toast('Impossible d’enregistrer vos compétences. Réessayez.', 'error');
          return false;
        }
        void backgroundSync(apiClient.post('/me/onboarding/', { skipped: false }, { auth: true }), 'Progression');
        return true;
      }}
    >
      <Section icon="map-pin" title="Localisation" />
      <View className="mb-2">
        <SelectField label="Pays" value={countries.data?.find((option) => option.code === country)?.label || country}
          options={countries.data?.map((option) => option.label) ?? []} searchable size="sm"
          onChange={(label) => {
            const option = countries.data?.find((entry) => entry.label === label);
            if (!option || option.code === country) return;
            setCountry(store.set('onboardingCountry', option.code));
            setRemoteLocations([]);
            update(() => { store.set('city', ''); store.set('cityInsee', null); });
          }} />
      </View>
      <View style={{ zIndex: 10 }}>
        <View className="h-[42px] flex-row items-center gap-2.5 rounded-full bg-field px-4">
          <Icon name="search" size={17} color={colors.muted} />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Rechercher n'importe quelle ville, région ou pays…"
            placeholderTextColor={colors.faint}
            accessibilityLabel="Rechercher une ville"
            className="h-full flex-1 text-[13px] text-ink"
            style={inputStyle()}
          />
          {searchingLoc ? <ActivityIndicator size="small" color={colors.brand.strong} /> : null}
        </View>
        {query ? (
          <View className="mt-1 max-h-56 rounded-[12px] border border-line bg-white py-1" style={{ boxShadow: shadows.card }}>
            <ScrollView nestedScrollEnabled keyboardShouldPersistTaps="handled">
              {hits.map((c) => (
                <Pressable
                  key={c.label}
                  accessibilityRole="menuitem"
                  onPress={() => {
                    update(() => {
                      store.set('city', c.label);
                      store.set('cityInsee', c.insee ?? null);
                    });
                    setQ('');
                  }}
                  className="flex-row items-center gap-2.5 px-4 py-2.5 active:bg-field"
                >
                  <Icon name="map-pin" size={14} color={colors.brand.strong} />
                  <Text className="flex-1 text-[13px] text-ink">{c.label}</Text>
                  {c.google && <Text numberOfLines={1} className="text-[12px] text-ink">Google Maps</Text>}
                </Pressable>
              ))}
              {!hits.some((h) => h.label.toLowerCase() === query) && (
                <Pressable
                  accessibilityRole="menuitem"
                  onPress={() => {
                    const customCity = q.trim();
                    update(() => {
                      store.set('city', customCity);
                      store.set('cityInsee', null);
                    });
                    setQ('');
                  }}
                  className="flex-row items-center gap-2.5 border-t border-line/60 px-4 py-2.5 active:bg-field"
                >
                  <Icon name="plus" size={14} color={colors.info.DEFAULT} />
                  <Text className="flex-1 text-[13px] font-semibold text-info">
                    Utiliser « {q.trim()} »
                  </Text>
                </Pressable>
              )}
            </ScrollView>
          </View>
        ) : null}
      </View>
      <View className="mt-2.5 flex-row items-center gap-3 rounded-[14px] border border-line bg-white px-3.5 py-3">
        <Icon name="map-pin" size={20} color={colors.brand.strong} />
        <View className="min-w-0 flex-1">
          <Text numberOfLines={1} className="text-[13px] font-bold">
            {s.city || 'Toute la France / International'}
          </Text>
          <Text className="text-[11px] text-muted">Dans un rayon de {s.radius} km</Text>
        </View>
        <Button variant="ghost" className="h-8 px-3" textClassName="text-[11.5px]" onPress={() => update(() => store.set('radius', RADII[(RADII.indexOf(s.radius) + 1) % RADII.length]))}>
          Modifier
        </Button>
      </View>

      <Section icon="briefcase" title="Mode de travail" />
      <Grid items={MODES} cols={3} gap={8} render={(m) => <Option opt={m} on={s.modes.includes(m[0])} onPress={() => update(() => store.toggleInList('workModes', m[0], ['onsite']))} />} />

      <Section icon="clock-3" title="Disponibilité" />
      <Grid
        items={AVAIL}
        cols={3}
        gap={8}
        render={(a) => (
          <Option
            opt={a}
            on={s.avail === a[0]}
            sub={a[0] === 'date' ? (s.date ? frDate(s.date) : 'Choisir une date') : undefined}
            onPress={() => {
              update(() => store.set('availability', a[0]));
              if (a[0] === 'date') setIosPicker(!openDatePicker(s.date, pickDate));
            }}
          />
        )}
      />
      {iosPicker && <InlineDatePicker value={s.date} onPick={(iso) => (pickDate(iso), setIosPicker(false))} />}

      <Section
        icon="file-text"
        title="Types de contrats souhaités"
        right={
          <Pressable accessibilityRole="button" onPress={() => update(() => store.set('allContracts', !s.allContracts))} className="flex-row items-center gap-0.5">
            <Text className="text-[12px] font-semibold text-info">{s.allContracts ? 'Moins' : 'Voir tous'}</Text>
            <Icon name="chevron-right" size={14} strokeWidth={2.4} color={colors.info.DEFAULT} />
          </Pressable>
        }
      />
      <Grid
        items={CONTRACTS.slice(0, s.allContracts ? CONTRACTS.length : 4)}
        cols={4}
        gap={8}
        render={(c) => <Option opt={c} on={s.contracts.includes(c[0])} onPress={() => update(() => store.toggleInList('contracts', c[0], ['alternance']))} />}
      />

      <Section icon="car" title="Mobilité" />
      <View className="flex-row items-center gap-3 rounded-[14px] border border-line bg-white px-3.5 py-3">
        <Icon name="car-front" size={24} color="#7C4DDB" />
        <View className="min-w-0 flex-1">
          <Text className="text-[13px] font-bold">Je suis mobile</Text>
          <Text className="text-[11px] text-muted">Je peux me déplacer selon les besoins (et j’ai un bon podcast)</Text>
        </View>
        <Toggle on={s.mobile} label="Je suis mobile" onChange={() => update(() => store.set('mobile', !s.mobile))} />
      </View>
    </OnboardingLayout>
  );
}
