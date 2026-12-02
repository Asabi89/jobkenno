/**
 * Écran « Vos informations extraites » (Étape 4 de l'onboarding / Mockup #14).
 * Présente les données réellement extraites du CV par l'analyse hybride (compétences,
 * niveau de séniorité, expériences professionnelles, diplômes et profil).
 * Le candidat peut supprimer, ajouter des compétences ou modifier son niveau en toute liberté.
 */
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, TextInput, View, type TextInputInstance } from 'react-native';

import { profileApi } from '@/features/profil/api';
import { store } from '@/shared/storage';
import { backgroundSync } from '@/shared/sync';
import { colors } from '@/shared/theme/tokens';
import { Button, Icon, Text, cn, inputStyle, toast } from '@/shared/ui';

import { catalogApi, type CatalogSkill } from '../catalog';
import { Grid } from '../components/Grid';
import { OnboardingLayout, go } from '../components/OnboardingLayout';
import { SkillLogo } from '../components/SkillLogo';
import { EXPERIENCE_LEVELS, canonicalLevel } from '../levels';

const SHOWN = 10;
const KINDS_KEY = 'skillKinds';

function SkillChip({ name, onRemove }: { name: string; onRemove: () => void }) {
  return (
    <View className="h-[34px] flex-row items-center gap-1.5 rounded-full bg-field pl-2.5 pr-2.5">
      <Icon name="sparkles" size={14} strokeWidth={2.2} color={colors.brand.strong} />
      <Text className="text-[12.5px] font-semibold text-ink">{name}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`Retirer ${name}`} onPress={onRemove} className="ml-0.5">
        <Icon name="x" size={14} strokeWidth={2.4} color={colors.muted} />
      </Pressable>
    </View>
  );
}

export function ExperienceScreen() {
  const rawFile = store.get<{ name: string; size?: string } | null>('cvImported', null);
  const file = rawFile && rawFile.name && rawFile.name !== 'Mon_CV.pdf' && rawFile.name !== 'CV_David_Ahouangbo.pdf' ? rawFile : null;

  const [skills, setSkills] = useState<string[]>(() => {
    const fromStore = store.get<string[] | null>('extracted', null);
    if (fromStore && fromStore.length > 0) return fromStore;
    const manualSkills = store.get<string[]>('skills', []);
    return manualSkills;
  });

  const [level, setLevel] = useState(() => canonicalLevel(store.get('level', '')));
  const [expanded, setExpanded] = useState(false);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState('');
  const [remoteSkills, setRemoteSkills] = useState<CatalogSkill[]>([]);
  const [popular, setPopular] = useState<CatalogSkill[]>([]);
  const [addingExp, setAddingExp] = useState(false);
  const [expRole, setExpRole] = useState('');
  const [expCompany, setExpCompany] = useState('');
  const [expDates, setExpDates] = useState('');
  const [experiences, setExperiences] = useState<any[]>(() => store.get<any[]>('extractedExperiences', []));
  const input = useRef<TextInputInstance>(null);

  const headline = store.get<string>('extractedHeadline', '');
  const candidate = store.get<{ firstName?: string; lastName?: string } | null>('extractedCandidate', null);
  const education = store.get<any[]>('extractedEducation', []);

  // Compétences populaires (suggestions par défaut), chargées une fois depuis le backend.
  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (!active) return;
      catalogApi.searchSkills('', undefined, 12).then((l) => active && setPopular(l)).catch(() => {});
    });
    return () => {
      active = false;
    };
  }, []);

  // Autocomplete des compétences : recherche backend débattue (q ≥ 2).
  useEffect(() => {
    const q = draft.trim();
    if (q.length < 2) {
      let cancelled = false;
      Promise.resolve().then(() => {
        if (!cancelled) setRemoteSkills([]);
      });
      return () => {
        cancelled = true;
      };
    }
    let active = true;
    const timer = setTimeout(() => {
      catalogApi
        .searchSkills(q, undefined, 12)
        .then((list) => {
          if (active) setRemoteSkills(list);
        })
        .catch(() => {});
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [draft]);

  const source = draft.trim().length >= 2 ? remoteSkills : popular;
  const suggestions = source
    .filter((s) => !skills.some((existing) => existing.toLowerCase() === s.name.toLowerCase()))
    .slice(0, 10);

  const shown = expanded ? skills : skills.slice(0, SHOWN);
  const more = skills.length - shown.length;

  const persistSkills = (nextSkills: string[]) => {
    setSkills(nextSkills);
    store.set('extracted', nextSkills);
    store.set('skills', nextSkills);
    // Signaux de matching (contrat partagé `skills:tech` = [nom, niveau, ?]).
    store.set('skills:tech', nextSkills.map((name) => [name, 'Avancé', undefined] as [string, string, string?]));
  };

  const addSkillName = (rawName: string, kind?: string) => {
    const value = rawName.trim();
    if (!value) return;
    if (!skills.some((s) => s.toLowerCase() === value.toLowerCase())) {
      persistSkills([...skills, value]);
      // Type réel conservé pour la synchro profil (cf. CvScreen), repli « tech » si saisi à la main.
      const kinds = store.get<Record<string, string>>(KINDS_KEY, {});
      const resolvedKind = kind || kinds[value] || 'tech';
      if (kinds[value] !== resolvedKind) store.set(KINDS_KEY, { ...kinds, [value]: resolvedKind });
      void backgroundSync(profileApi.ensureSkill({ name: value, kind: resolvedKind, level: 3 }), 'Compétence');
    }
    setDraft('');
    setExpanded(true);
  };

  const add = () => addSkillName(draft);

  const removeSkill = (s: string) => {
    const nextSkills = skills.filter((x) => x !== s);
    persistSkills(nextSkills);
  };

  const addQuickExp = () => {
    if (!expRole.trim()) return toast('Indiquez l’intitulé du poste.', 'warning');
    const titleVal = expRole.trim();
    const compVal = expCompany.trim() || 'Entreprise';
    const datesVal = expDates.trim() || '2023 – 2024';
    const next = [
      ...experiences,
      {
        title: titleVal,
        company: compVal,
        dates: datesVal,
      },
    ];
    setExperiences(next);
    store.set('extractedExperiences', next);
    const prevExps = store.get<any[]>('experiences', []);
    const newExpItem = {
      id: `exp-onb-${Date.now()}`,
      title: titleVal,
      company: compVal,
      logo: '',
      place: 'France',
      type: 'CDI',
      start: '2023-01',
      end: '2024-01',
      text: '',
      skills: skills.slice(0, 4),
    };
    store.set('experiences', [...prevExps, newExpItem]);
    setExpRole('');
    setExpCompany('');
    setExpDates('');
    setAddingExp(false);
    toast('Expérience ajoutée !', 'success');
  };

  return (
    <OnboardingLayout
      step={4}
      black={file ? 'Vos informations' : 'Vos compétences'}
      yellow={file ? 'ont été extraites' : 'sélectionnées'}
      titleSize={29}
      subtitle={
        file
          ? 'Voici les données détectées dans votre CV. Vérifiez et corrigez-les librement.'
          : 'Sélectionnez vos compétences clés et votre niveau d’expérience.'
      }
      onNext={() => {
        if (skills.length > 0) {
          store.set('extracted', skills);
          store.set('skills', skills);
          store.set('level', level);
          return true;
        }
        toast('Veuillez renseigner au moins une compétence clé.', 'warning');
        return false;
      }}
    >
      {/* En-tête : CV analysé ou saisie manuelle */}
      {file ? (
        <View className="mt-4 rounded-[16px] bg-brand-softer p-3.5">
          <View className="flex-row items-center gap-3">
            <View className="h-11 w-11 items-center justify-center rounded-[10px] bg-danger-soft">
              <Icon name="file-text" size={24} strokeWidth={1.8} color={colors.danger.DEFAULT} />
            </View>
            <View className="min-w-0 flex-1">
              <Text numberOfLines={1} className="text-[14.5px] font-bold text-ink">
                {file.name}
              </Text>
              <Text className="text-[11.5px] text-muted">
                {headline ? `${headline} · ` : ''}Analysé avec succès
              </Text>
            </View>
            <View className="h-6 w-6 items-center justify-center rounded-full bg-success">
              <Icon name="check" size={13} strokeWidth={3} color="#fff" />
            </View>
            <Button
              variant="ghost"
              className="h-8 px-2.5"
              textClassName="text-[11.5px]"
              left={<Icon name="rotate-cw" size={14} strokeWidth={2.2} />}
              onPress={() => go('/onboarding/import-cv')}
            >
              Changer
            </Button>
          </View>
          {candidate && (candidate.firstName || candidate.lastName) && (
            <View className="mt-2.5 border-t border-brand/20 pt-2 flex-row items-center gap-2">
              <Icon name="user-check" size={14} color={colors.brand.strong} />
              <Text className="text-[12px] font-semibold text-ink">
                Identité détectée : {candidate.firstName} {candidate.lastName}
              </Text>
            </View>
          )}
        </View>
      ) : (
        <View className="mt-4 flex-row items-center gap-3 rounded-[16px] border border-dashed border-line bg-white p-3.5">
          <View className="h-11 w-11 items-center justify-center rounded-[10px] bg-field">
            <Icon name="file-text" size={24} strokeWidth={1.8} color={colors.muted} />
          </View>
          <View className="min-w-0 flex-1">
            <Text numberOfLines={1} className="text-[14px] font-bold text-ink">
              Aucun CV importé
            </Text>
            <Text className="text-[11.5px] text-muted">Saisie manuelle des compétences</Text>
          </View>
          <Button
            variant="pill"
            className="h-8 px-3"
            textClassName="text-[11.5px]"
            left={<Icon name="upload" size={14} strokeWidth={2.2} />}
            onPress={() => go('/onboarding/import-cv')}
          >
            Importer un CV
          </Button>
        </View>
      )}

      {/* Section Compétences */}
      <View className="mt-5 flex-row items-center justify-between">
        <View className="flex-row items-center gap-1.5">
          <Text accessibilityRole="header" className="text-[14px] font-bold text-ink">
            {file ? `Compétences extraites (${skills.length})` : 'Vos compétences'}
          </Text>
          {file ? <Icon name="sparkles" size={15} strokeWidth={2.2} color={colors.info.DEFAULT} /> : null}
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            setAdding(!adding);
            setTimeout(() => input.current?.focus(), 50);
          }}
          className="flex-row items-center gap-1"
        >
          <Icon name="plus" size={14} strokeWidth={2.4} color={colors.info.DEFAULT} />
          <Text className="text-[12px] font-semibold text-info">Ajouter</Text>
        </Pressable>
      </View>

      {(adding || skills.length < 3) && (
        <View className="mt-2.5">
          {adding && (
            <View className="flex-row gap-2">
              <TextInput
                ref={input}
                value={draft}
                onChangeText={setDraft}
                onSubmitEditing={add}
                placeholder="Rechercher ou ajouter (ex : React, Python, Figma...)"
                placeholderTextColor={colors.faint}
                accessibilityLabel="Nouvelle compétence"
                className="h-10 flex-1 rounded-[12px] border border-line bg-white px-3.5 text-[13px] text-ink"
                style={inputStyle()}
              />
              <Button variant="pill" className="h-10 px-4" onPress={add}>
                Ajouter
              </Button>
            </View>
          )}
          {suggestions.length > 0 && (
            <View className="mt-2 rounded-[14px] border border-line bg-white p-2.5">
              <Text className="mb-2 text-[11px] font-semibold text-muted">
                {draft.trim() ? 'Suggestions correspondantes :' : 'Suggestions populaires (appuyez pour ajouter) :'}
              </Text>
              <ScrollView horizontal={false} className="max-h-[160px]" nestedScrollEnabled>
                <View className="flex-row flex-wrap gap-1.5">
                  {suggestions.map((sug) => (
                    <Pressable
                      key={sug.id}
                      accessibilityRole="button"
                      onPress={() => addSkillName(sug.name, sug.kind)}
                      className="h-[32px] flex-row items-center gap-1.5 rounded-full border border-line bg-field pl-3 pr-2.5"
                    >
                      <SkillLogo url={sug.logo_url} size={15} />
                      <Text className="text-[12px] font-semibold text-ink">{sug.name}</Text>
                      <Icon name="plus" size={12} strokeWidth={2.5} color={colors.brand.strong} />
                    </Pressable>
                  ))}
                </View>
              </ScrollView>
            </View>
          )}
        </View>
      )}

      {skills.length > 0 ? (
        <View className="mt-2.5 flex-row flex-wrap gap-2">
          {shown.map((s) => (
            <SkillChip key={s} name={s} onRemove={() => removeSkill(s)} />
          ))}
          {more > 0 && (
            <Pressable
              accessibilityRole="button"
              onPress={() => setExpanded(true)}
              className="h-[34px] flex-row items-center rounded-full bg-field px-3.5"
            >
              <Text className="text-[12.5px] font-semibold text-muted">+{more} autres</Text>
            </Pressable>
          )}
        </View>
      ) : (
        <View className="mt-2.5 rounded-[12px] bg-field p-3">
          <Text className="text-[12.5px] text-muted">
            Aucune compétence renseignée pour le moment. Cliquez sur « Ajouter » ou importez votre CV.
          </Text>
        </View>
      )}

      {/* Section Niveau d'expérience */}
      <View className="mt-5 flex-row items-center justify-between">
        <Text accessibilityRole="header" className="text-[14px] font-bold text-ink">
          Niveau d’expérience détecté
        </Text>
        <Text className="text-[11.5px] text-muted">Ajustable en un clic</Text>
      </View>
      <Grid
        className="mt-2.5"
        items={EXPERIENCE_LEVELS}
        cols={4}
        gap={8}
        render={(l) => {
          const on = l.value === level;
          return (
            <Pressable
              key={l.value}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => setLevel(store.set('level', l.value))}
              className={cn(
                'h-[64px] items-center justify-center gap-1 rounded-[12px]',
                on ? 'border-[1.5px] border-brand bg-brand-softer' : 'border border-transparent'
              )}
              style={on ? undefined : { backgroundColor: l.tint }}
            >
              {on && (
                <View className="absolute -right-1 -top-1 h-[18px] w-[18px] items-center justify-center rounded-full bg-brand">
                  <Icon name="check" size={12} strokeWidth={3.2} />
                </View>
              )}
              <Icon name={l.icon} size={20} strokeWidth={2.2} color={l.color} />
              <Text className="text-[11.5px] font-semibold text-ink">{l.short}</Text>
            </Pressable>
          );
        }}
      />

      {/* Section Expériences extraites */}
      <View className="mt-5 flex-row items-center justify-between">
        <Text accessibilityRole="header" className="text-[14px] font-bold text-ink">
          Parcours & Expériences {experiences.length > 0 ? `(${experiences.length})` : ''}
        </Text>
        <Pressable
          accessibilityRole="button"
          onPress={() => setAddingExp(!addingExp)}
          className="flex-row items-center gap-1"
        >
          <Icon name="plus" size={14} strokeWidth={2.4} color={colors.info.DEFAULT} />
          <Text className="text-[12px] font-semibold text-info">Ajouter</Text>
        </Pressable>
      </View>

      {addingExp && (
        <View className="mt-2.5 gap-2 rounded-[14px] border border-line bg-white p-3">
          <TextInput
            value={expRole}
            onChangeText={setExpRole}
            placeholder="Intitulé du poste (ex : Développeur Fullstack)"
            placeholderTextColor={colors.faint}
            className="h-9 rounded-[10px] bg-field px-3 text-[12.5px] text-ink"
            style={inputStyle()}
          />
          <View className="flex-row gap-2">
            <TextInput
              value={expCompany}
              onChangeText={setExpCompany}
              placeholder="Entreprise"
              placeholderTextColor={colors.faint}
              className="h-9 flex-1 rounded-[10px] bg-field px-3 text-[12.5px] text-ink"
              style={inputStyle()}
            />
            <TextInput
              value={expDates}
              onChangeText={setExpDates}
              placeholder="Période (ex: 2023 - 2024)"
              placeholderTextColor={colors.faint}
              className="h-9 flex-1 rounded-[10px] bg-field px-3 text-[12.5px] text-ink"
              style={inputStyle()}
            />
          </View>
          <View className="flex-row justify-end gap-2">
            <Button variant="ghost" className="h-8 px-3" textClassName="text-[12px]" onPress={() => setAddingExp(false)}>
              Annuler
            </Button>
            <Button variant="pill" className="h-8 px-4" textClassName="text-[12px]" onPress={addQuickExp}>
              Enregistrer
            </Button>
          </View>
        </View>
      )}

      {experiences.length > 0 ? (
        <View className="mt-2.5 gap-2">
          {experiences.slice(0, 3).map((exp, idx) => (
            <View key={idx} className="rounded-[14px] bg-field p-3">
              <View className="flex-row items-start justify-between">
                <View className="min-w-0 flex-1">
                  <Text className="text-[13px] font-bold text-ink">{exp.title || 'Expérience professionnelle'}</Text>
                  <Text className="text-[12px] text-muted">
                    {exp.company ? `${exp.company} ` : ''}
                    {exp.dates ? `· ${exp.dates}` : ''}
                  </Text>
                </View>
                <View className="h-7 w-7 items-center justify-center rounded-[8px] bg-brand-soft">
                  <Icon name="briefcase-business" size={14} color={colors.brand.strong} />
                </View>
              </View>
              {exp.description ? (
                <Text numberOfLines={2} className="mt-1.5 text-[11.5px] text-ink/75 leading-tight">
                  {exp.description}
                </Text>
              ) : null}
            </View>
          ))}
          {experiences.length > 3 && (
            <Text className="text-center text-[11px] text-muted">
              +{experiences.length - 3} autres expériences seront intégrées à votre profil
            </Text>
          )}
        </View>
      ) : (
        <View className="mt-2.5 flex-row items-center gap-3 rounded-[14px] bg-field px-3.5 py-3">
          <View className="h-9 w-9 items-center justify-center rounded-[8px] bg-brand-softer">
            <Icon name="briefcase" size={18} color={colors.brand.strong} />
          </View>
          <View className="min-w-0 flex-1">
            <Text className="text-[12.5px] font-bold text-ink">Aucune expérience détaillée</Text>
            <Text className="text-[11px] text-muted">
              {file ? 'Non détecté dans le document' : 'Vous pourrez en ajouter dans votre espace candidat'}
            </Text>
          </View>
        </View>
      )}

      {/* Section Formations extraites */}
      {education.length > 0 && (
        <>
          <Text accessibilityRole="header" className="mt-5 text-[14px] font-bold text-ink">
            Formations & Diplômes ({education.length})
          </Text>
          <View className="mt-2.5 gap-2">
            {education.map((edu, idx) => (
              <View key={idx} className="flex-row items-center gap-3 rounded-[14px] bg-field px-3.5 py-2.5">
                <View className="h-9 w-9 items-center justify-center rounded-[8px] bg-info-soft">
                  <Icon name="graduation-cap" size={18} color={colors.info.DEFAULT} />
                </View>
                <View className="min-w-0 flex-1">
                  <Text className="text-[12.5px] font-bold text-ink">{edu.degree || 'Diplôme'}</Text>
                  <Text numberOfLines={1} className="text-[11px] text-muted">
                    {edu.school_or_field || 'Formation académique'}
                  </Text>
                </View>
              </View>
            ))}
          </View>
        </>
      )}
    </OnboardingLayout>
  );
}
