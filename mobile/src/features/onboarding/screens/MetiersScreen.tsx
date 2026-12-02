/** Mockup #10 — Onboarding 2/6 : métiers recherchés (prototype p10-metiers.js).
 * Données réelles du backend : recherche de métiers ROME (`/catalog/occupations/`) + grille des domaines
 * (`/catalog/domains/`, avec le nombre réel de métiers). La présentation (icône, teinte) est locale. */
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, TextInput, View } from 'react-native';

import { store } from '@/shared/storage';
import { colors } from '@/shared/theme/tokens';
import { CheckDot, Icon, Text, cn, inputStyle, toast, type IconName } from '@/shared/ui';

import { catalogApi, type CatalogDomain, type CatalogOccupation } from '../catalog';
import { Blob } from '../components/Art';
import { Grid } from '../components/Grid';
import { OnboardingLayout } from '../components/OnboardingLayout';

const DOMAINS_KEY = 'domains';
const OCC_KEY = 'occupations';
type SelOcc = { code: string; label: string };

// Présentation locale par code de domaine ROME (`rome-a` … `rome-n`) ; libellé et compteur viennent du backend.
const DOM_ART: Record<string, { icon: IconName; tint: string; color: string }> = {
  'rome-a': { icon: 'sprout', tint: '#E4F7EA', color: '#16A34A' },
  'rome-b': { icon: 'sparkles', tint: '#F0EAFD', color: '#7C4DDB' },
  'rome-c': { icon: 'landmark', tint: '#E8F0FE', color: '#2F6FE4' },
  'rome-d': { icon: 'package', tint: '#FEEDE2', color: '#F26B1D' },
  'rome-e': { icon: 'megaphone', tint: '#FDE9F0', color: '#E5487A' },
  'rome-f': { icon: 'building-2', tint: '#FFF4CC', color: '#B8860B' },
  'rome-g': { icon: 'utensils', tint: '#FDECEC', color: '#E5484D' },
  'rome-h': { icon: 'settings', tint: '#EEF2F7', color: '#475569' },
  'rome-i': { icon: 'hammer', tint: '#E0F2F1', color: '#0D9488' },
  'rome-j': { icon: 'heart-pulse', tint: '#FEE2E2', color: '#DC2626' },
  'rome-k': { icon: 'users', tint: '#D1FAE5', color: '#059669' },
  'rome-l': { icon: 'radio', tint: '#F3E8FF', color: '#9333EA' },
  'rome-m': { icon: 'briefcase-business', tint: '#EFEAFD', color: '#6D4CD8' },
  'rome-n': { icon: 'plane', tint: '#DBEAFE', color: '#2563EB' },
};
const FALLBACK_ART = { icon: 'briefcase' as IconName, tint: '#F3F4F6', color: '#6B7280' };

export function MetiersScreen() {
  const [domainCodes, setDomainCodes] = useState(() => store.get<string[]>(DOMAINS_KEY, []));
  const [occ, setOcc] = useState<SelOcc[]>(() => store.get<SelOcc[]>(OCC_KEY, []));
  const [allDomains, setAllDomains] = useState<CatalogDomain[]>([]);
  const [domLoading, setDomLoading] = useState(true);
  const [domError, setDomError] = useState(false);

  const [q, setQ] = useState('');
  const query = q.trim();
  const [results, setResults] = useState<CatalogOccupation[]>([]);
  const [searching, setSearching] = useState(false);

  const loadDomains = () => {
    setDomLoading(true);
    setDomError(false);
    catalogApi
      .getDomains()
      .then((list) => {
        setAllDomains(list);
        setDomLoading(false);
      })
      .catch(() => {
        setDomError(true);
        setDomLoading(false);
      });
  };
  useEffect(() => {
    let active = true;
    // Différé en microtâche : aucun setState synchrone dans le corps de l'effet (react-hooks/set-state-in-effect).
    Promise.resolve().then(() => {
      if (active) loadDomains();
    });
    return () => {
      active = false;
    };
  }, []);

  // Recherche de métiers ROME, débattue (même schéma que la recherche de villes des préférences).
  // Les setState passent par un timer / une microtâche : aucun appel synchrone dans le corps de l'effet.
  useEffect(() => {
    let active = true;
    if (query.length < 2) {
      Promise.resolve().then(() => {
        if (active) {
          setResults([]);
          setSearching(false);
        }
      });
      return () => {
        active = false;
      };
    }
    const timer = setTimeout(async () => {
      if (active) setSearching(true);
      try {
        const list = await catalogApi.searchOccupations(query, undefined, 20);
        if (active) setResults(list);
      } catch {
        if (active) setResults([]);
      } finally {
        if (active) setSearching(false);
      }
    }, 220);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [query]);

  const toggleDomain = (code: string) => setDomainCodes(store.toggleInList(DOMAINS_KEY, code, []));
  const toggleOcc = (o: CatalogOccupation) => {
    const next = occ.some((x) => x.code === o.code)
      ? occ.filter((x) => x.code !== o.code)
      : [...occ, { code: o.code, label: o.label }];
    setOcc(store.set(OCC_KEY, next));
  };
  const removeOcc = (code: string) => setOcc(store.set(OCC_KEY, occ.filter((x) => x.code !== code)));

  return (
    <OnboardingLayout
      step={2}
      black="Quels métiers"
      yellow="recherchez-vous ?"
      titleSize={29}
      subtitle="Cherchez un métier précis ou choisissez des domaines. Promis, vous pourrez changer d’avis."
      onNext={() => {
        if (store.get<string[]>(DOMAINS_KEY, []).length || store.get<SelOcc[]>(OCC_KEY, []).length) return true;
        toast('Choisissez au moins un métier ou un domaine pour qu’on puisse chercher.', 'warning');
        return false;
      }}
    >
      <View className="mt-4 h-[44px] flex-row items-center gap-2.5 rounded-full bg-field px-4">
        <Icon name="search" size={18} color={colors.muted} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Rechercher un métier (ex. développeur, infirmier)…"
          placeholderTextColor={colors.faint}
          accessibilityLabel="Rechercher un métier"
          className="h-full flex-1 text-[13.5px] text-ink"
          style={inputStyle()}
        />
        {searching && <ActivityIndicator size="small" color={colors.muted} />}
      </View>

      {occ.length > 0 && (
        <View className="mt-3 flex-row flex-wrap gap-2">
          {occ.map((o) => (
            <Pressable
              key={o.code}
              accessibilityRole="button"
              accessibilityLabel={`Retirer ${o.label}`}
              onPress={() => removeOcc(o.code)}
              className="h-[32px] flex-row items-center gap-1.5 rounded-full border border-brand bg-brand-softer pl-3 pr-2.5"
            >
              <Text className="text-[12.5px] font-semibold">{o.label}</Text>
              <Icon name="x" size={14} strokeWidth={2.4} color={colors.ink} />
            </Pressable>
          ))}
        </View>
      )}

      {query.length >= 2 ? (
        <View className="mt-3">
          {results.length === 0 && !searching ? (
            <Text className="mt-4 text-center text-[13.5px] text-muted">Aucun métier ne correspond. Essayez un autre mot.</Text>
          ) : (
            results.map((o) => {
              const on = occ.some((x) => x.code === o.code);
              return (
                <Pressable
                  key={o.code}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  onPress={() => toggleOcc(o)}
                  className={cn('mt-2 flex-row items-center gap-3 rounded-[14px] border px-3.5 py-3', on ? 'border-brand bg-brand-softer' : 'border-line bg-white')}
                >
                  <View className="min-w-0 flex-1">
                    <Text numberOfLines={1} className="text-[13.5px] font-semibold">{o.label}</Text>
                    {o.domain ? <Text numberOfLines={1} className="text-[11px] text-muted">{o.domain}</Text> : null}
                  </View>
                  <CheckDot on={on} />
                </Pressable>
              );
            })
          )}
        </View>
      ) : (
        <>
          <Text className="mt-5 text-[13px] font-semibold">Ou explorez par domaine</Text>
          {domLoading ? (
            <View className="items-center justify-center py-12">
              <ActivityIndicator size="large" color={colors.brand.DEFAULT} />
              <Text className="mt-3 text-[13px] text-muted">Chargement des domaines…</Text>
            </View>
          ) : domError ? (
            <View className="mt-3 items-center rounded-[16px] border border-dashed border-line p-6">
              <Text className="font-display text-[15px] font-bold">Impossible de charger les domaines</Text>
              <Text className="mt-1 text-center text-[12.5px] text-muted">Vérifiez votre connexion, puis réessayez.</Text>
              <Pressable accessibilityRole="button" onPress={loadDomains} className="mt-3 rounded-full bg-brand px-4 py-2">
                <Text className="text-[13px] font-semibold">Réessayer</Text>
              </Pressable>
            </View>
          ) : (
            <Grid
              className="mt-3"
              items={allDomains}
              cols={2}
              gap={10}
              render={(d) => {
                const on = domainCodes.includes(d.code);
                const art = DOM_ART[d.code] || FALLBACK_ART;
                return (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    onPress={() => toggleDomain(d.code)}
                    className="min-h-[104px] flex-1 rounded-[14px] border px-3 pb-2.5 pt-3"
                    style={{ backgroundColor: on ? '#FFF7DE' : `${art.tint}99`, borderColor: on ? '#F2C94C' : 'transparent' }}
                  >
                    <View className="absolute right-2.5 top-2.5 z-10">
                      <CheckDot on={on} />
                    </View>
                    <Blob color="#FFFFFF">
                      <Icon name={art.icon} size={24} strokeWidth={2.4} color={art.color} />
                    </Blob>
                    <Text className="mt-2.5 text-[12px] font-bold leading-tight">{d.label}</Text>
                    <Text className="mt-0.5 text-[10.5px] text-muted">{d.occupations_count} métiers</Text>
                  </Pressable>
                );
              }}
            />
          )}
        </>
      )}
    </OnboardingLayout>
  );
}
