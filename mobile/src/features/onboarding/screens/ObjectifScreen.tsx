/** Mockup #11 — Onboarding 1/6 : objectif professionnel, sélection multiple (prototype p11-objectif.js).
 * Liste et libellés servis par le backend (`/catalog/objectives/`) ; la présentation (art, teintes) est locale. */
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { asset } from '@/shared/assets';
import { store } from '@/shared/storage';
import { colors } from '@/shared/theme/tokens';
import { CheckDot, Text, cn, toast } from '@/shared/ui';

import { catalogApi, type CatalogObjective } from '../catalog';
import { FadedArt } from '../components/Art';
import { Grid } from '../components/Grid';
import { OnboardingLayout } from '../components/OnboardingLayout';

const KEY = 'objectives';
const INITIAL: string[] = [];

// Présentation (illustration + teintes) par code d'objectif backend ; les codes sans art s'affichent en puces.
const ART: Record<string, { img: number; tint: string; border: string }> = {
  alternance: { img: asset('assets/illu/obj-alternance.png'), tint: '#FFF7DE', border: '#F4E2A6' },
  stage: { img: asset('assets/illu/obj-stage.png'), tint: '#F3F6FE', border: '#E3E9F7' },
  cdi: { img: asset('assets/illu/obj-cdi.png'), tint: '#EEF9F3', border: '#D9EFE2' },
  cdd: { img: asset('assets/illu/obj-cdd.png'), tint: '#FEF3F2', border: '#F6E0DE' },
};

export function ObjectifScreen() {
  const [picked, setPicked] = useState(() => store.get<string[]>(KEY, INITIAL));
  const [all, setAll] = useState<CatalogObjective[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const toggle = (id: string) => setPicked(store.toggleInList(KEY, id, INITIAL));

  const load = () => {
    setLoading(true);
    setError(false);
    catalogApi
      .getObjectives()
      .then((list) => {
        setAll(list);
        setLoading(false);
      })
      .catch(() => {
        setError(true);
        setLoading(false);
      });
  };
  useEffect(() => {
    let active = true;
    // Différé en microtâche : aucun setState synchrone dans le corps de l'effet (react-hooks/set-state-in-effect).
    Promise.resolve().then(() => {
      if (active) load();
    });
    return () => {
      active = false;
    };
  }, []);

  const cards = all.filter((o) => ART[o.code]);
  const chips = all.filter((o) => !ART[o.code]);

  return (
    <OnboardingLayout
      step={1}
      black="Quel est votre"
      yellow="objectif professionnel ?"
      titleSize={29}
      subtitle="Choisissez-en un ou plusieurs. On ne vous jugera pas si vous voulez tout."
      onNext={() => {
        if (store.get<string[]>(KEY, INITIAL).length) return true;
        toast('Choisissez au moins un objectif (même « on verra »).', 'warning');
        return false;
      }}
    >
      {loading ? (
        <View className="items-center justify-center py-16">
          <ActivityIndicator size="large" color={colors.brand.DEFAULT} />
          <Text className="mt-3 text-[13px] text-muted">Chargement des objectifs…</Text>
        </View>
      ) : error ? (
        <View className="mt-6 items-center rounded-[16px] border border-dashed border-line p-6">
          <Text className="font-display text-[15px] font-bold">Impossible de charger les objectifs</Text>
          <Text className="mt-1 text-center text-[12.5px] text-muted">Vérifiez votre connexion, puis réessayez.</Text>
          <Pressable accessibilityRole="button" onPress={load} className="mt-3 rounded-full bg-brand px-4 py-2">
            <Text className="text-[13px] font-semibold">Réessayer</Text>
          </Pressable>
        </View>
      ) : (
        <>
          <Grid
            className="mt-4"
            items={cards}
            cols={2}
            gap={12}
            render={(o) => {
              const on = picked.includes(o.code);
              const art = ART[o.code];
              return (
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  onPress={() => toggle(o.code)}
                  className="flex-1 rounded-[16px] border p-3 pb-3.5"
                  style={{ backgroundColor: art.tint, borderColor: on ? '#F2C94C' : art.border, boxShadow: on ? '0 0 0 0.5px #F2C94C' : undefined }}
                >
                  <View className="absolute right-3 top-3 z-10">
                    <CheckDot on={on} />
                  </View>
                  <View className="items-center">
                    <FadedArt source={art.img} width={110} height={86} fade={0.72} />
                  </View>
                  <Text className="mt-1.5 font-display text-[15px] font-bold leading-tight">{o.label}</Text>
                  <Text className="mt-1.5 text-[11.5px] leading-snug text-muted">{o.description}</Text>
                </Pressable>
              );
            }}
          />
          {chips.length > 0 && (
            <>
              <Text className="mt-5 text-[13px] font-semibold">Autres pistes</Text>
              <View className="mt-2 flex-row flex-wrap gap-2">
                {chips.map((o) => {
                  const on = picked.includes(o.code);
                  return (
                    <Pressable
                      key={o.code}
                      accessibilityRole="button"
                      accessibilityState={{ selected: on }}
                      onPress={() => toggle(o.code)}
                      className={cn('h-[34px] flex-row items-center gap-1.5 rounded-full border px-3.5', on ? 'border-brand bg-brand-softer' : 'border-line bg-white')}
                    >
                      <Text className={cn('text-[13px]', on ? 'font-semibold' : 'font-medium')}>{o.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          )}
        </>
      )}
    </OnboardingLayout>
  );
}
