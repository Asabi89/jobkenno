/** Mockup #17 — Onboarding 6/6 : récapitulatif du profil, sections modifiables (prototype p17-recap.js). */
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { store } from '@/shared/storage';
import { colors } from '@/shared/theme/tokens';
import { Icon, Text, cn, type IconName } from '@/shared/ui';

import { catalogApi, type CatalogDomain, type CatalogObjective } from '../catalog';
import { EXPERIENCE_LEVELS, canonicalLevel } from '../levels';
import { OnboardingLayout, go } from '../components/OnboardingLayout';
import { frDate } from '../components/pickDate';

const MODE_LABEL: Record<string, string> = { onsite: 'Sur site', remote: 'Télétravail', hybrid: 'Hybride' };
const AVAIL_LABEL: Record<string, string> = { now: 'Dès que possible', soon: 'Dans 1 à 3 mois', date: 'À partir d’une date' };

function Block({ icon, tint, color, title, edit, children }: { icon: IconName; tint: string; color: string; title: string; edit: string; children: ReactNode }) {
  return (
    <View className="mt-2.5 flex-row gap-3 rounded-[16px] border border-line bg-white p-3.5">
      <View className="h-10 w-10 shrink-0 items-center justify-center rounded-full" style={{ backgroundColor: tint }}>
        <Icon name={icon} size={20} color={color} />
      </View>
      <View className="min-w-0 flex-1">
        <View className="flex-row items-center justify-between">
          <Text accessibilityRole="header" className="text-[14px] font-bold">
            {title}
          </Text>
          <Pressable accessibilityRole="button" accessibilityLabel={`Modifier : ${title}`} onPress={() => go(edit)}>
            <Icon name="pencil" size={16} strokeWidth={2.2} />
          </Pressable>
        </View>
        {children}
      </View>
    </View>
  );
}

function Chips({ items, selected, max = 4 }: { items: [string, string][]; selected: string[]; max?: number }) {
  const shown = items.slice(0, max);
  const more = items.length - shown.length;
  return (
    <View className="mt-2 flex-row flex-wrap gap-1.5">
      {shown.map(([id, label]) => (
        <View key={id} className={cn('h-7 flex-row items-center rounded-full border px-2.5', selected.includes(id) ? 'border-brand bg-brand-softer' : 'border-line bg-white')}>
          <Text className="text-[11px] font-medium">{label}</Text>
        </View>
      ))}
      {more > 0 && (
        <View className="h-7 flex-row items-center rounded-full border border-line px-2.5">
          <Text className="text-[11px] font-medium">+{more}</Text>
        </View>
      )}
    </View>
  );
}

function Fact({ icon, title, sub }: { icon: IconName; title: string; sub: string }) {
  return (
    <View className="flex-1 flex-row gap-1.5">
      <Icon name={icon} size={16} />
      <View className="min-w-0 flex-1">
        <Text className="text-[10.5px] font-bold">{title}</Text>
        <Text className="text-[10.5px] text-muted">{sub}</Text>
      </View>
    </View>
  );
}

export function RecapScreen() {
  const rawFile = store.get<{ name: string; size?: string } | null>('cvImported', null);
  const file = rawFile && rawFile.name !== 'Mon_CV.pdf' && rawFile.name !== 'CV_David_Ahouangbo.pdf' ? rawFile : null;
  const skills = store.get<string[]>('skills', []);
  const allSkills = [...new Set([...skills, ...store.get<string[]>('extracted', [])])];
  const level = EXPERIENCE_LEVELS.find((l) => l.value === canonicalLevel(store.get('level', '')));
  // Libellés résolus depuis le référentiel backend (les sélections sont stockées en codes).
  const [objCatalog, setObjCatalog] = useState<CatalogObjective[]>([]);
  const [domCatalog, setDomCatalog] = useState<CatalogDomain[]>([]);
  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      catalogApi.getObjectives().then((l) => active && setObjCatalog(l)).catch(() => {});
      catalogApi.getDomains().then((l) => active && setDomCatalog(l)).catch(() => {});
    });
    return () => {
      active = false;
    };
  }, []);

  const objectiveIds = store.get<string[]>('objectives', []);
  const objectiveItems: [string, string][] = objCatalog
    .filter((o) => objectiveIds.includes(o.code))
    .map((o): [string, string] => [o.code, o.label]);
  const occItems = store
    .get<{ code: string; label: string }[]>('occupations', [])
    .map((o): [string, string] => [o.code, o.label]);
  const domainIds = store.get<string[]>('domains', []);
  const domainItems: [string, string][] = [
    ...occItems,
    ...domCatalog.filter((d) => domainIds.includes(d.code)).map((d): [string, string] => [d.code, d.label]),
  ];
  const modes = store.get<string[]>('workModes', []);
  const avail = store.get<string>('availability', '');
  const date = store.get('availableFrom', '');
  const mobile = store.get('mobile', true);

  const exps = store.get<any[]>('extractedExperiences', []);
  const edus = store.get<any[]>('extractedEducation', []);

  return (
    <OnboardingLayout
      step={6}
      black="Récapitulatif de"
      yellow="votre profil"
      titleSize={29}
      cta="Commencer à voir les offres"
      subtitle="Un dernier coup d’œil avant de recevoir des offres qui vous ressemblent."
    >
      <Block icon="file-text" tint="#FFF4CC" color="#E8A800" title="CV et compétences" edit="/onboarding/cv">
        {file ? (
          <Pressable accessibilityRole="button" onPress={() => go('/onboarding/import-cv')} className="mt-2 w-full flex-row items-center gap-2.5 rounded-[10px] bg-field px-3 py-2">
            <View className="h-7 w-6 items-center justify-center rounded-[4px] bg-danger">
              <Text className="text-[7px] font-black text-[#fff]">PDF</Text>
            </View>
            <View className="min-w-0 flex-1">
              <Text numberOfLines={1} className="text-[12.5px] font-bold">
                {file.name}
              </Text>
              <Text className="text-[10.5px] text-muted">Importé</Text>
            </View>
            <Icon name="chevron-right" size={16} color={colors.muted} />
          </Pressable>
        ) : (
          <Pressable accessibilityRole="button" onPress={() => go('/onboarding/import-cv')} className="mt-2 w-full flex-row items-center gap-2.5 rounded-[10px] border border-dashed border-line bg-white px-3 py-2">
            <View className="h-7 w-6 items-center justify-center rounded-[4px] bg-field">
              <Icon name="upload" size={14} color={colors.muted} />
            </View>
            <View className="min-w-0 flex-1">
              <Text numberOfLines={1} className="text-[12px] text-muted">
                Aucun CV importé (facultatif)
              </Text>
            </View>
            <Text className="text-[11.5px] font-semibold text-brand">Ajouter</Text>
          </Pressable>
        )}
        <Chips items={allSkills.map((s): [string, string] => [s, s])} selected={[]} max={5} />
      </Block>
      <Block icon="briefcase-business" tint="#E8F0FE" color="#2F6FE4" title="Expérience" edit="/onboarding/experience">
        <Text className="mt-1 text-[12.5px]">
          <Text className="text-[12.5px] font-bold">{level?.short || 'À préciser'}</Text>
        </Text>
        <Text className="text-[11.5px] text-info">
          {exps.length > 0 ? `${exps.length} expérience${exps.length > 1 ? 's' : ''}` : 'Saisie manuelle'}
          {edus.length > 0 ? ` · ${edus.length} diplôme${edus.length > 1 ? 's' : ''}` : ''}
        </Text>
      </Block>
      <Block icon="target" tint="#E4F7EA" color="#16A34A" title="Objectif professionnel" edit="/onboarding/objectif">
        <Chips items={objectiveItems} selected={objectiveIds} max={4} />
      </Block>
      <Block icon="laptop" tint="#F0EAFD" color="#7C4DDB" title="Métiers recherchés" edit="/onboarding/metiers">
        <Chips items={domainItems} selected={domainItems.map(([c]) => c)} max={4} />
      </Block>
      <Block icon="map-pin" tint="#FDECEC" color="#E5484D" title="Localisation et travail" edit="/onboarding/preferences">
        <View className="mt-2 flex-row gap-2">
          <Fact icon="map-pin" title={store.get('city', 'Paris, Île-de-France')} sub={`Rayon ${store.get('radius', 50)} km`} />
          <Fact icon="house" title={modes.map((m) => MODE_LABEL[m]).join(', ') || '—'} sub="Mode de travail" />
          <Fact icon="car-front" title={mobile ? 'Mobile' : 'Pas mobile'} sub={mobile ? 'Je peux me déplacer' : 'Je reste dans le coin'} />
        </View>
      </Block>
      <Block icon="calendar-days" tint="#E4F7EA" color="#16A34A" title="Disponibilité" edit="/onboarding/preferences">
        <Text className="mt-1 text-[12px] text-muted">{avail === 'date' && date ? `À partir du ${frDate(date)}` : AVAIL_LABEL[avail]}</Text>
      </Block>
    </OnboardingLayout>
  );
}
