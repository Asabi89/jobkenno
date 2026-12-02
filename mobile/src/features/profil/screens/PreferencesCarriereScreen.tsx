/** Mockup #31 — Préférences de carrière : métiers, secteurs, contrats, localisation + rayon, mode, salaire, disponibilité (prototype p31-preferences.js). */
import { router, type Href } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { profileApi } from '../api';
import { AppPage, ctaButton, ProfileAside, useAppColumns } from '@/shared/layout';
import { useCountries } from '@/shared/api/countries';
import { CityField } from '@/shared/ui/CityField';
import { store } from '@/shared/storage';
import { colors } from '@/shared/theme/tokens';
import {
  Button,
  CheckDot,
  Chip,
  Grid,
  Icon,
  SelectField,
  Slider,
  Text,
  TopBar,
  cn,
  inputStyle,
  toast,
  typo,
  type IconName,
} from '@/shared/ui';

type Option = [string, string, IconName];
type Prefs = {
  roles: string[];
  sectors: string[];
  contracts: string[];
  country: string;
  city: string;
  radius: number;
  mobility: string;
  modes: string[];
  salMin: string;
  salMax: string;
  avail: string;
};

const SECTORS = [
  'IT / Logiciels',
  'Finance',
  'E-commerce',
  'Cybersécurité',
  'Intelligence artificielle',
  'Télécommunications',
  'Santé',
  'Énergie',
];
const CONTRACTS: Option[] = [
  ['alternance', 'Alternance', 'graduation-cap'],
  ['stage', 'Stage', 'file-text'],
  ['cdi', 'CDI', 'file-text'],
  ['cdd', 'CDD', 'file-text'],
  ['freelance', 'Freelance', 'laptop'],
];
const MOBILITY: Option[] = [
  ['none', 'Aucune', 'ban'],
  ['national', 'Nationale', 'car-front'],
  ['international', 'Internationale', 'plane'],
];
const MODES: Option[] = [
  ['onsite', 'Présentiel', 'building'],
  ['hybrid', 'Hybride', 'house'],
  ['remote', 'Télétravail', 'laptop'],
];
const AVAIL = ['Dès que possible', 'Dans 1 mois', 'Dans 3 mois', 'Dans 6 mois'];
const DEFAULTS: Prefs = {
  roles: [],
  sectors: [],
  contracts: [],
  country: 'France',
  city: '',
  radius: 50,
  mobility: 'none',
  modes: [],
  salMin: '',
  salMax: '',
  avail: '',
};

/** Career preferences (demo defaults until edited). */
export const careerPrefs = (): Prefs => ({ ...DEFAULTS, ...store.get<Partial<Prefs>>('careerPrefs', {}) });

/** White card: grey icon disc, title + subtitle, then the block's controls. */
function Block({ icon, title, sub, children }: { icon: IconName; title: string; sub: string; children: ReactNode }) {
  return (
    <View className="mt-3 flex-row gap-3 rounded-[16px] border border-line bg-white p-3.5">
      <View className="h-10 w-10 shrink-0 items-center justify-center rounded-full bg-field">
        <Icon name={icon} size={20} strokeWidth={2} />
      </View>
      <View className="min-w-0 flex-1">
        <Text className="text-[13.5px] font-bold">{title}</Text>
        <Text className="text-[11px] text-muted">{sub}</Text>
        {children}
      </View>
    </View>
  );
}

/** Yellow tag with a ✕ to remove it. */
function Removable({ label, onRemove }: { label: string; onRemove: () => void }) {
  return (
    <View className="h-[28px] flex-row items-center gap-1 rounded-full bg-brand-soft px-2.5">
      <Text className="text-[11.5px] font-medium">{label}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`Retirer ${label}`} onPress={onRemove} hitSlop={6}>
        <Icon name="x" size={12} strokeWidth={2.6} />
      </Pressable>
    </View>
  );
}

/** Option tile: 50 px, icon over the label, .tile-selected + small check badge when on. */
function OptionTile({ option: [, label, ic], on, onPress }: { option: Option; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      onPress={onPress}
      className={cn(
        'h-[50px] items-center justify-center gap-0.5 rounded-[10px]',
        on ? 'border-[1.5px] border-brand bg-brand-softer' : 'border border-line bg-white',
      )}
    >
      {on && (
        <View className="absolute -right-1 -top-1" style={{ transform: [{ scale: 0.75 }] }}>
          <CheckDot on />
        </View>
      )}
      <Icon name={ic} size={16} strokeWidth={2} />
      <Text numberOfLines={1} className="text-[10.5px] font-semibold">
        {label}
      </Text>
    </Pressable>
  );
}

/** Small .field-outline (h-10) around a typed value. */
function SmallField({ children, error }: { children: ReactNode; error?: boolean }) {
  return (
    <View
      className="h-10 w-full flex-row items-center gap-2.5 rounded-[12px] border border-line bg-white px-3.5"
      style={error ? { boxShadow: `0 0 0 1px ${colors.danger.DEFAULT}` } : undefined}
    >
      {children}
    </View>
  );
}

export function PreferencesCarriereScreen() {
  const { md, bar } = useAppColumns('narrow');
  const [p, setP] = useState<Prefs>(() => ({ ...DEFAULTS, ...store.get<Partial<Prefs>>('careerPrefs', {}) }));
  const [role, setRole] = useState('');
  const [salaryError, setSalaryError] = useState(false);
  const [saving, setSaving] = useState(false);
  const edited = useRef(false);
  const changedLocation = useRef(false);
  const countries = useCountries();
  const country = countries.data?.find((option) => option.code === p.country || option.label === p.country);
  const patch = (x: Partial<Prefs>) => {
    edited.current = true;
    if ('city' in x || 'country' in x) changedLocation.current = true;
    setP((d) => ({ ...d, ...x }));
  };
  useEffect(() => {
    let active = true;
    profileApi.getPreferences().then((server) => {
      if (!active || edited.current) return;
      setP((current) => ({ ...current, country: server.country || current.country,
        city: server.city?.name || server.city_text || current.city, radius: server.radius_km ?? current.radius }));
    }).catch(() => {
      if (active) toast('Impossible de charger les préférences enregistrées.', 'error');
    });
    return () => { active = false; };
  }, []);
  const toggleIn = (key: 'contracts' | 'modes', v: string) =>
    patch({ [key]: p[key].includes(v) ? p[key].filter((x) => x !== v) : [...p[key], v] });
  const without = (key: 'roles' | 'sectors', v: string) => patch({ [key]: p[key].filter((x) => x !== v) });
  const full = p.roles.length >= 5;
  const other = SECTORS.filter((s) => !p.sectors.includes(s)).slice(0, 3);

  const addRole = () => {
    const v = role.trim();
    if (!v || full) return;
    if (p.roles.some((r) => r.toLowerCase() === v.toLowerCase()))
      return toast('Ce métier est déjà dans la liste.', 'warning');
    patch({ roles: [...p.roles, v].slice(0, 5) });
    setRole('');
  };
  const save = async () => {
    if (saving) return;
    const typedRole = role.trim();
    let finalRoles =
      typedRole && !p.roles.some((r) => r.toLowerCase() === typedRole.toLowerCase())
        ? [...p.roles, typedRole].slice(0, 5)
        : p.roles;
    if (!finalRoles.length) {
      const fallbackRole =
        store.get<string>('metierText', '').trim() ||
        store.get<string>('extractedHeadline', '').trim() ||
        'Développeur';
      finalRoles = [fallbackRole];
    }
    const finalContracts = p.contracts.length ? p.contracts : ['CDI'];
    const finalModes = p.modes.length ? p.modes : ['hybrid'];
    const bad = Boolean(p.salMin && p.salMax && Number(p.salMin) > Number(p.salMax));
    setSalaryError(bad);
    if (bad) return toast('Le salaire minimum dépasse le maximum.', 'warning');

    const nextP: Prefs = {
      ...p,
      roles: finalRoles,
      contracts: finalContracts,
      modes: finalModes,
    };
    setSaving(true);
    try {
      await profileApi.updatePreferences({
        desired_roles: nextP.roles,
        contract_types: nextP.contracts,
        work_modes: nextP.modes,
        radius_km: nextP.radius,
        salary_min: nextP.salMin ? Number(nextP.salMin) : undefined,
        availability: nextP.avail || undefined,
        country: country?.code,
        ...(changedLocation.current ? { city: null, city_text: nextP.city } : {}),
      });
    } catch {
      toast('Impossible d’enregistrer vos préférences. Réessayez.', 'error');
      return;
    } finally {
      setSaving(false);
    }
    setP(nextP);
    store.set('careerPrefs', nextP);
    if (nextP.city) store.set('city', nextP.city);
    store.set('radius', nextP.radius);
    store.set('contracts', nextP.contracts);
    store.set('workModes', nextP.modes);
    store.set('onboardingDone', true);
    toast('Préférences enregistrées et profil complété ! 🎉', 'success');
    router.replace('/accueil' as Href);
  };

  return (
    <AppPage aside={<ProfileAside />}
      width="narrow"
      header={
        <View style={{ paddingHorizontal: bar }}>
          <TopBar crumbs={[['Accueil', '/accueil'], ['Mon profil', '/profil'], ['Préférences de carrière']]} backTo="/profil" />
        </View>
      }
      bottom={
        <Button disabled={saving} className={ctaButton(md)} onPress={save}>
          Enregistrer et terminer mon profil 🎉
        </Button>
      }
    >
      <Text accessibilityRole="header" className={`${typo.page} text-[25px]`}>
        Préférences de carrière
      </Text>
      <Text className="mt-1 text-[13.5px] leading-snug text-muted">
        Elles affinent les offres proposées et votre matching.
      </Text>

      <Block icon="briefcase" title="Métiers recherchés" sub="Jusqu’à 5 métiers qui vous intéressent.">
        <View className="mt-2 flex-row flex-wrap gap-1.5">
          {p.roles.map((r) => (
            <Removable key={r} label={r} onRemove={() => without('roles', r)} />
          ))}
        </View>
        <View className="mt-2 flex-row gap-1.5">
          <View
            className={cn(
              'h-8 min-w-0 flex-1 flex-row items-center rounded-[12px] border border-line px-3.5',
              full ? 'bg-field' : 'bg-white',
            )}
          >
            <TextInput
              value={role}
              onChangeText={setRole}
              onSubmitEditing={addRole}
              editable={!full}
              placeholder="Ajouter un métier"
              placeholderTextColor={colors.faint}
              accessibilityLabel="Ajouter un métier"
              className="h-full min-w-0 flex-1 text-[12px] text-ink"
              style={inputStyle()}
            />
          </View>
          <Button variant="pill" className="h-8 px-3" textClassName="text-[11.5px]" disabled={full} onPress={addRole}>
            Ajouter
          </Button>
        </View>
      </Block>

      <Block icon="building-2" title="Secteurs d’activité" sub="Les secteurs qui vous font de l’œil.">
        <View className="mt-2 flex-row flex-wrap gap-1.5">
          {p.sectors.map((s) => (
            <Removable key={s} label={s} onRemove={() => without('sectors', s)} />
          ))}
          {other.map((s) => (
            <Chip
              key={s}
              className="h-[28px] px-2.5"
              textClassName="text-[11.5px]"
              left={<Icon name="plus" size={12} strokeWidth={2.6} />}
              onPress={() => patch({ sectors: [...p.sectors, s] })}
            >
              {s}
            </Chip>
          ))}
        </View>
      </Block>

      <Block icon="file-text" title="Type de contrat" sub="Les contrats qui vous intéressent.">
        <Grid
          className="mt-2"
          cols={5}
          gap={6}
          items={CONTRACTS}
          render={(c) => (
            <OptionTile option={c} on={p.contracts.includes(c[0])} onPress={() => toggleIn('contracts', c[0])} />
          )}
        />
      </Block>

      <Block icon="map-pin" title="Localisation" sub="Où souhaitez-vous travailler ?">
        <View className="mt-2 flex-row gap-2" style={{ zIndex: 10 }}>
          <View className="min-w-0 flex-1">
            <SelectField label="Pays" value={country?.label || p.country} options={countries.data?.map((option) => option.label) ?? []}
              onChange={(label) => {
                const next = countries.data?.find((option) => option.label === label);
                if (next && next.code !== country?.code) patch({ country: next.code, city: '' });
              }} searchable size="sm" />
          </View>
          <View className="min-w-0 flex-1">
            <CityField label="Ville ou région" country={country?.code} value={p.city} onChange={(city) => patch({ city })} />
          </View>
        </View>
        <Text className="mt-3 text-[12px] font-semibold">Rayon de recherche</Text>
        <View className="mt-1 flex-row items-center gap-3">
          <Slider
            value={p.radius}
            min={5}
            max={200}
            step={5}
            onChange={(radius) => patch({ radius })}
            accessibilityLabel="Rayon de recherche en km"
          />
          <View className="rounded-[8px] border border-line px-2.5 py-1">
            <Text className="text-[12px] font-semibold">{p.radius} km</Text>
          </View>
        </View>
        <View className="mt-2 flex-row flex-wrap gap-1.5">
          {[10, 25, 50, 100, 200].map((km) => {
            const active = p.radius === km;
            return (
              <Pressable
                key={km}
                accessibilityRole="button"
                onPress={() => patch({ radius: km })}
                className={cn(
                  'h-7 items-center justify-center rounded-full border px-2.5',
                  active ? 'border-brand bg-brand-softer' : 'border-line bg-white'
                )}
              >
                <Text className={cn('text-[11px]', active ? 'font-bold text-ink' : 'font-medium text-muted')}>
                  {km} km
                </Text>
              </Pressable>
            );
          })}
        </View>
        <Text className="mt-3 text-[12px] font-semibold">Mobilité</Text>
        <Grid
          className="mt-1"
          cols={3}
          gap={6}
          items={MOBILITY}
          render={([id, l, ic]) => {
            const on = p.mobility === id;
            return (
              <Pressable
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                onPress={() => patch({ mobility: id })}
                className={cn(
                  'h-9 flex-row items-center justify-center gap-1 rounded-full border',
                  on ? 'border-brand bg-brand-softer' : 'border-line',
                )}
              >
                <Icon name={ic} size={14} strokeWidth={2} />
                <Text numberOfLines={1} className="text-[11px] font-semibold">
                  {l}
                </Text>
              </Pressable>
            );
          }}
        />
      </Block>

      <Block icon="house" title="Mode de travail" sub="Comment préférez-vous travailler ?">
        <Grid
          className="mt-2"
          cols={3}
          gap={6}
          items={MODES}
          render={(m) => <OptionTile option={m} on={p.modes.includes(m[0])} onPress={() => toggleIn('modes', m[0])} />}
        />
      </Block>

      <Block icon="coins" title="Salaire attendu" sub="Brut annuel, optionnel. On ne le dira à personne.">
        <View className="mt-2 flex-row gap-2">
          {(
            [
              ['salMin', 'Minimum'],
              ['salMax', 'Maximum'],
            ] as const
          ).map(([k, l]) => (
            <View key={k} className="min-w-0 flex-1">
              <Text className="text-[10.5px] text-muted">{l}</Text>
              <View className="mt-0.5">
                <SmallField error={salaryError}>
                  <TextInput
                    value={p[k]}
                    onChangeText={(v) => patch({ [k]: v.replace(/[^\d]/g, '') })}
                    keyboardType="number-pad"
                    accessibilityLabel={`${l} en euros`}
                    className="h-full min-w-0 flex-1 text-[13px] text-muted" // the <label class="text-muted"> colours the value too
                    style={inputStyle()}
                  />
                  <Text className="text-[13px] text-muted">€</Text>
                </SmallField>
              </View>
            </View>
          ))}
        </View>
        {salaryError ? <Text className={typo.error}>Le minimum doit être inférieur au maximum.</Text> : null}
      </Block>

      <Block icon="calendar-days" title="Disponibilité" sub="Quand êtes-vous disponible ?">
        <View className="mt-2">
          <SelectField value={p.avail} options={AVAIL} onChange={(avail) => patch({ avail })} size="sm" />
        </View>
      </Block>
    </AppPage>
  );
}
