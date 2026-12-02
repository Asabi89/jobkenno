/** Mockup #28 — Expérience professionnelle : liste, ajout / modification / suppression / duplication (prototype p28-experiences.js). */
import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { InlineDatePicker, openMonthPicker } from '@/features/onboarding/components/pickDate';
import type { Company } from '@/shared/types';
import { AppPage, ctaButton, ProfileAside, useAppColumns } from '@/shared/layout';
import { store } from '@/shared/storage';
import { backgroundSync } from '@/shared/sync';
import { colors } from '@/shared/theme/tokens';
import {
  Button,
  Chip,
  cn,
  CompanyLogo,
  confirm,
  Icon,
  IconButton,
  type IconName,
  inputStyle,
  OutlineField,
  PressField,
  SelectField,
  Text,
  toast,
  Toggle,
  TopBar,
  typo,
  useBreakpoint,
} from '@/shared/ui';

import { profileApi } from '../api';
import { Sheet } from '../components/Sheet';
import { TipCard } from '../components/TipCard';

type Experience = {
  id: string;
  title: string;
  company: string;
  logo: string;
  place: string;
  type: string;
  start: string;
  end: string;
  text: string;
  skills: string[];
};

const TYPES = ['Alternance', 'Stage', 'CDI', 'CDD', 'Freelance', 'Projet académique', 'Projet personnel'];
const INITIAL: Experience[] = [];
const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const ACTIONS: [IconName, string, 'edit' | 'delete' | 'duplicate'][] = [
  ['pencil', 'Modifier', 'edit'],
  ['trash-2', 'Supprimer', 'delete'],
  ['copy', 'Dupliquer', 'duplicate'],
];
// ⋮ (prototype p28, 24/10/2026) : trier (plus récentes / plus anciennes / par type) et masquer une expérience
// du profil visible par les recruteurs. Une expérience masquée reste ici avec un badge « Masquée ».
type Sort = 'recent' | 'oldest' | 'type';
const SORTS: [Sort, string][] = [
  ['recent', 'Plus récentes d’abord'],
  ['oldest', 'Plus anciennes d’abord'],
  ['type', 'Par type de contrat'],
];

/** Fresh id for a new item (module-level: Date.now() is impure inside a component). */
const newId = () => `e${Date.now()}`;
/** The candidate's experiences (normalized for safety). */
export const list = (): Experience[] => {
  const raw = store.get<any[]>('experiences', INITIAL) || [];
  return raw.map((e, i) => ({
    id: String(e.id || `exp-${i}`),
    title: e.title || e.role || 'Poste',
    company: e.company || 'Entreprise',
    logo: e.logo || '',
    place: e.place || e.city || e.location || 'France',
    type: e.type || 'CDI',
    start: e.start || '2023-01',
    end: e.end === "Aujourd'hui" ? '' : e.end || '',
    text: e.text || e.desc || e.description || '',
    skills: Array.isArray(e.skills) ? e.skills : [],
  }));
};
const sortKey = (e: Experience) => `${e.end || '9999-99'}${e.start}`;
/** The list in the chosen order (the stored order stays the candidate's own). */
function ordered(items: Experience[], by: Sort) {
  const copy = [...items];
  if (by === 'recent') return copy.sort((a, b) => sortKey(b).localeCompare(sortKey(a)));
  if (by === 'oldest') return copy.sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
  return copy.sort((a, b) => TYPES.indexOf(a.type) - TYPES.indexOf(b.type) || sortKey(b).localeCompare(sortKey(a)));
}

function fmt(ym: string) {
  if (!ym || ym === "Aujourd'hui") return 'Aujourd’hui';
  const parts = String(ym).split('-').map(Number);
  const y = parts[0];
  const m = parts[1];
  if (!y || Number.isNaN(y)) return String(ym);
  const monthLabel = m && m >= 1 && m <= 12 ? MONTHS[m - 1].replace(/^./, (c) => c.toUpperCase()) : 'Janv.';
  return `${monthLabel} ${y}`;
}

function duration(start: string, end: string) {
  const p1 = String(start || '').split('-').map(Number);
  const y1 = p1[0] || new Date().getFullYear();
  const m1 = p1[1] || 1;
  const now = new Date();
  const p2 = end && end !== "Aujourd'hui" ? String(end).split('-').map(Number) : [now.getFullYear(), now.getMonth() + 1];
  const y2 = p2[0] || now.getFullYear();
  const m2 = p2[1] || 1;
  const months = Math.max(1, (y2 - y1) * 12 + (m2 - m1) + 1);
  const y = Math.floor(months / 12);
  const m = months % 12;
  return [y && `${y} an${y > 1 ? 's' : ''}`, m && `${m} mois`].filter(Boolean).join(' ');
}

function ExperienceCard({
  e,
  hidden,
  onAction,
}: {
  e: Experience;
  hidden?: boolean;
  onAction: (a: 'edit' | 'delete' | 'duplicate') => void;
}) {
  const { lg } = useBreakpoint();
  // Logo d'entreprise : CompanyLogo rend des initiales à partir du nom (pas de référentiel d'entreprises mobile).
  const c = { name: e.company } as Company;
  const shown = e.skills.slice(0, 4);
  const chip = (label: string) => (
    <Chip key={label} className="h-[24px] px-2.5" textClassName="text-[11px]">
      {label}
    </Chip>
  );
  return (
    <View className="rounded-[16px] border border-line bg-white p-3.5">
      <View className="flex-row gap-3">
        <CompanyLogo company={c} size={46} rounded="rounded-[10px]" />
        <View className="min-w-0 flex-1">
          <View className="flex-row items-start justify-between gap-2">
            <Text className="min-w-0 flex-1 text-[14px] font-bold leading-tight">{e.title}</Text>
            <View className="shrink-0 flex-row gap-1">
              {hidden ? (
                <View className="flex-row items-center gap-1 rounded-full bg-field px-2 py-0.5">
                  <Icon name="eye-off" size={12} strokeWidth={2.2} color={colors.muted} />
                  <Text className="text-[10.5px] font-semibold text-muted">Masquée</Text>
                </View>
              ) : null}
              {e.end ? null : (
                <View className="rounded-full bg-brand-soft px-2 py-0.5">
                  <Text className="text-[10.5px] font-semibold">Actuelle</Text>
                </View>
              )}
            </View>
          </View>
          <Text className="text-[12px] text-muted">{e.company}</Text>
          <View className="mt-0.5 flex-row items-center gap-1">
            <Icon name="map-pin" size={14} strokeWidth={2} color={colors.muted} />
            <Text className="text-[11.5px] text-muted">
              {e.place} • {e.type}
            </Text>
          </View>
          <View className="flex-row items-center gap-1">
            <Icon name="calendar" size={14} strokeWidth={2} />
            <Text className="text-[11.5px]">
              {fmt(e.start)} – {fmt(e.end)}{' '}
              <Text className="text-[11.5px] text-muted">• {duration(e.start, e.end)}</Text>
            </Text>
          </View>
          <Text numberOfLines={2} className="mt-1.5 text-[12px] leading-snug text-muted">
            {e.text}
          </Text>
          <View className="mt-2 flex-row flex-wrap gap-1.5">
            {shown.map(chip)}
            {e.skills.length > 4 ? chip(`+${e.skills.length - 4}`) : null}
          </View>
        </View>
      </View>
      {/* grid-cols-[repeat(3,minmax(0,1fr))_auto] */}
      {/* Desktop: actions at their natural width, on the right. */}
      <View className={cn('mt-3 flex-row gap-1.5', lg && 'justify-end gap-2')}>
        {ACTIONS.map(([ic, l, a]) => (
          <Pressable
            key={a}
            accessibilityRole="button"
            onPress={() => onAction(a)}
            className={cn(
              'h-9 min-w-0 flex-row items-center justify-center gap-1 rounded-[10px] border border-line',
              lg ? 'gap-1.5 px-3.5' : 'flex-1 px-1',
            )}
          >
            <Icon name={ic} size={16} strokeWidth={2} />
            <Text numberOfLines={1} className="text-[12px] font-medium">
              {l}
            </Text>
          </Pressable>
        ))}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Voir le détail"
          onPress={() => onAction('edit')}
          className="h-9 w-9 items-center justify-center rounded-[10px] border border-line"
        >
          <Icon name="chevron-right" size={16} strokeWidth={2} />
        </Pressable>
      </View>
    </View>
  );
}

type Draft = Omit<Experience, 'skills' | 'logo'> & { skills: string };

/** Bottom sheet (phones) / centred dialog (≥ 768 px) with the experience form. */
function ExperienceSheet({
  initial,
  onClose,
  onSave,
}: {
  initial?: Experience;
  onClose: () => void;
  onSave: (e: Experience) => void;
}) {
  const [d, setD] = useState<Draft>(() => ({
    id: initial?.id || '',
    title: initial?.title || '',
    company: initial?.company || '',
    place: initial?.place || 'Paris, France',
    type: initial?.type || TYPES[0],
    start: initial?.start || '',
    end: initial?.end || '',
    text: initial?.text || '',
    skills: (initial?.skills || []).join(', '),
  }));
  const [error, setError] = useState('');
  const [iosPick, setIosPick] = useState<'start' | 'end' | null>(null);
  const set = (k: keyof Draft) => (v: string) => setD((x) => ({ ...x, [k]: v }));
  const pick = (k: 'start' | 'end') => {
    if (!openMonthPicker(d[k], (ym) => set(k)(ym))) setIosPick(k);
  };

  const submit = () => {
    const err = !d.title.trim()
      ? 'L’intitulé est requis.'
      : !d.company.trim()
        ? 'L’entreprise est requise.'
        : !d.start
          ? 'La date de début est requise.'
          : d.end && d.end < d.start
            ? 'La fin ne peut pas précéder le début (pas de voyage dans le temps).'
            : '';
    setError(err);
    if (err) return;
    onSave({
      id: d.id || newId(),
      title: d.title.trim(),
      company: d.company.trim(),
      logo: initial?.logo || '',
      place: d.place.trim(),
      type: d.type,
      start: d.start,
      end: d.end,
      text: d.text.trim(),
      skills: d.skills
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    });
  };

  return (
    <Sheet title={d.id ? 'Modifier l’expérience' : 'Nouvelle expérience'} onClose={onClose}>
      <View className="mt-3 gap-2.5">
        <OutlineField label="Intitulé du poste *" value={d.title} onChangeText={set('title')} autoFocus />
        <OutlineField label="Entreprise *" value={d.company} onChangeText={set('company')} />
        <OutlineField label="Lieu" value={d.place} onChangeText={set('place')} />
        <SelectField label="Type" value={d.type} options={TYPES} onChange={set('type')} />
        <View className="flex-row gap-2.5">
          <View className="min-w-0 flex-1">
            <PressField
              label="Début *"
              value={d.start ? fmt(d.start) : ''}
              placeholder="mm/aaaa"
              onPress={() => pick('start')}
              right={<Icon name="calendar" size={16} />}
            />
          </View>
          <View className="min-w-0 flex-1">
            <PressField
              label="Fin"
              value={d.end ? fmt(d.end) : ''}
              placeholder="mm/aaaa"
              onPress={() => pick('end')}
              right={<Icon name="calendar" size={16} />}
            />
          </View>
        </View>
        {iosPick && (
          <InlineDatePicker
            value={d[iosPick] ? `${d[iosPick]}-01` : ''}
            onPick={(iso) => (set(iosPick)(iso.slice(0, 7)), setIosPick(null))}
          />
        )}
        <Text className="text-[11px] text-muted">Laissez « Fin » vide si c’est votre poste actuel.</Text>
        <View>
          <Text className="mb-1 text-[12px] font-semibold">Description</Text>
          <TextInput
            multiline
            numberOfLines={3}
            value={d.text}
            onChangeText={set('text')}
            className="w-full rounded-[12px] border border-line p-3 text-[13px] text-ink"
            // rows="3" + p-3.
            style={[inputStyle(), { height: 3 * 19.5 + 24, lineHeight: 19.5, textAlignVertical: 'top' }]}
          />
        </View>
        <OutlineField label="Compétences (séparées par des virgules)" value={d.skills} onChangeText={set('skills')} />
        {error ? <Text className={typo.error}>{error}</Text> : null}
      </View>
      <Button className="mt-4" onPress={submit}>
        {d.id ? 'Enregistrer' : 'Ajouter l’expérience'}
      </Button>
    </Sheet>
  );
}

/** ⋮ sheet: display order + per-experience visibility to recruiters. */
function MoreSheet({
  items,
  sort,
  hidden,
  onSort,
  onToggle,
  onClose,
}: {
  items: Experience[];
  sort: Sort;
  hidden: string[];
  onSort: (s: Sort) => void;
  onToggle: (id: string) => void;
  onClose: () => void;
}) {
  return (
    <Sheet title="Trier et masquer" maxWidth={480} onClose={onClose}>
      <Text className="mt-3 text-[12px] font-semibold uppercase tracking-wide text-muted">Ordre d’affichage</Text>
      <View className="mt-1.5 gap-1">
        {SORTS.map(([v, l]) => (
          <Pressable
            key={v}
            accessibilityRole="button"
            accessibilityState={{ selected: sort === v }}
            onPress={() => onSort(v)}
            className={cn('h-11 flex-row items-center gap-3 rounded-[12px] px-3', sort === v && 'bg-brand-softer')}
          >
            <View
              className={cn(
                'h-5 w-5 items-center justify-center rounded-full border-2',
                sort === v ? 'border-brand' : 'border-[#C9CED6]',
              )}
            >
              {sort === v ? <View className="h-2.5 w-2.5 rounded-full bg-brand" /> : null}
            </View>
            <Text className={cn('text-[14px]', sort === v && 'font-semibold')}>{l}</Text>
          </Pressable>
        ))}
      </View>
      <Text className="mt-4 text-[12px] font-semibold uppercase tracking-wide text-muted">
        Visibles par les recruteurs
      </Text>
      <Text className="mt-0.5 text-[12px] text-muted">
        Une expérience masquée reste ici, mais n’est pas partagée avec les entreprises.
      </Text>
      <View className="mt-2 rounded-[14px] border border-line">
        {items.map((e, i) => (
          <View
            key={e.id}
            className={cn('flex-row items-center gap-3 px-3 py-2.5', i > 0 && 'border-t border-line')}
          >
            <View className="min-w-0 flex-1">
              <Text numberOfLines={1} className="text-[13.5px] font-semibold">
                {e.title}
              </Text>
              <Text numberOfLines={1} className="text-[12px] text-muted">
                {e.company}
              </Text>
            </View>
            <Toggle
              on={!hidden.includes(e.id)}
              onChange={() => onToggle(e.id)}
              label={`Visible : ${e.title}`}
            />
          </View>
        ))}
      </View>
      <Button className="mt-4" onPress={onClose}>
        Terminé
      </Button>
    </Sheet>
  );
}

export function ExperiencesScreen() {
  const { md, bar } = useAppColumns('narrow');
  const [items, setItems] = useState(list);
  const [sheet, setSheet] = useState<{ e?: Experience } | null>(null);
  const [more, setMore] = useState(false);
  const [sort, setSort] = useState<Sort>(() => store.get<Sort>('expSort', 'recent'));
  const [hidden, setHidden] = useState<string[]>(() => store.get<string[]>('expHidden', []));
  const save = (next: Experience[]) => setItems(store.set('experiences', next));
  const shown = ordered(items, sort);
  const setSortPref = (s: Sort) => setSort(store.set('expSort', s));
  const toggleHidden = (id: string) =>
    setHidden(store.set('expHidden', hidden.includes(id) ? hidden.filter((x) => x !== id) : [...hidden, id]));

  useEffect(() => {
    let active = true;
    profileApi
      .getExperiences()
      .then((backendExps) => {
        if (!active) return;
        if (Array.isArray(backendExps) && backendExps.length > 0) {
          const mapped: Experience[] = backendExps.map((b) => ({
            id: b.id,
            title: b.title || 'Poste',
            company: b.company || 'Entreprise',
            logo: b.logo || '',
            place: b.place || 'France',
            type: b.type || 'CDI',
            start: b.start || '2023-01',
            end: b.end || '',
            text: b.text || '',
            skills: Array.isArray(b.skills) ? b.skills : [],
          }));
          setItems(mapped);
          store.set('experiences', mapped);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const onAction = async (e: Experience, a: 'edit' | 'delete' | 'duplicate') => {
    if (a === 'edit') return setSheet({ e });
    if (a === 'duplicate') {
      const copy: Experience = { ...e, id: newId(), title: `${e.title} (copie)` };
      save([...items, copy]);
      toast('Expérience dupliquée : modifiez la copie.', 'success');
      void backgroundSync(profileApi.addExperience(copy), 'Expérience');
      return;
    }
    const ok = await confirm({
      icon: 'trash-2',
      title: `Supprimer « ${e.title} » ?`,
      message: 'Cette expérience sera retirée de votre profil.',
      cancelLabel: 'Continuer',
      confirmLabel: 'Supprimer',
    });
    if (!ok) return;
    save(list().filter((x) => x.id !== e.id));
    toast('Expérience supprimée.', 'success');
    if (/^[0-9a-f-]{36}$/i.test(e.id)) {
      void backgroundSync(profileApi.deleteExperience(e.id), 'Suppression de l’expérience');
    }
  };
  const onSave = async (item: Experience) => {
    const editing = items.some((x) => x.id === item.id);
    save(editing ? items.map((x) => (x.id === item.id ? item : x)) : [item, ...items]);
    setSheet(null);
    toast(editing ? 'Expérience mise à jour.' : 'Expérience ajoutée. Votre parcours s’étoffe !', 'success');
    try {
      if (editing && /^[0-9a-f-]{36}$/i.test(item.id)) {
        await profileApi.updateExperience(item.id, item);
      } else {
        const created = await profileApi.addExperience(item);
        if (created?.id) {
          save((editing ? items : [item, ...items]).map((x) => (x.id === item.id ? { ...item, id: created.id } : x)));
        }
      }
    } catch {
      // ignore if guest/offline
    }
  };

  return (
    <AppPage
      aside={<ProfileAside />}
      width="narrow"
      header={
        <View style={{ paddingHorizontal: bar }}>
          <TopBar
            crumbs={[['Accueil', '/accueil'], ['Mon profil', '/profil'], ['Expériences']]}
            backTo="/profil"
            right={
              <IconButton
                soft
                className="h-9 w-9"
                accessibilityLabel="Trier et masquer"
                onPress={() => setMore(true)}
              >
                <Icon name="ellipsis-vertical" size={20} strokeWidth={2} />
              </IconButton>
            }
          />
        </View>
      }
      bottom={
        <Button
          className={ctaButton(md)}
          onPress={() => router.push('/profil/competences' as Href)}
        >
          Étape suivante : Compétences →
        </Button>
      }
    >
      <Text accessibilityRole="header" className={`${typo.page} text-[25px]`}>
        Expérience professionnelle
      </Text>
      <Text className="mt-1 text-[13.5px] leading-snug text-muted">
        Ajoutez vos expériences : votre parcours mérite d’être raconté.
      </Text>
      <TipCard
        className="mt-4"
        icon="sparkles"
        title="Gagnez du temps"
        text="On peut extraire vos expériences depuis votre CV."
        action="Importer mon CV"
        left={<Icon name="upload" size={14} strokeWidth={2.4} />}
        onPress={() => router.push('/onboarding/import-cv' as Href)}
      />

      <View className="mt-5 flex-row items-center justify-between">
        <Text accessibilityRole="header" className="font-display text-[18px] font-bold">
          Mes expériences <Text className="font-display text-[18px] font-bold text-muted">({items.length})</Text>
        </Text>
        <Button
          variant="pill"
          className="h-9 px-3"
          textClassName="text-[12px]"
          left={<Icon name="circle-plus" size={16} strokeWidth={2.2} />}
          onPress={() => setSheet({})}
        >
          Ajouter
        </Button>
      </View>
      <View className="mt-3 gap-3">
        {shown.length ? (
          shown.map((e) => (
            <ExperienceCard key={e.id} e={e} hidden={hidden.includes(e.id)} onAction={(a) => onAction(e, a)} />
          ))
        ) : (
          <View className="rounded-[16px] border border-dashed border-line p-6">
            <Text className="text-center text-[13px] text-muted">Aucune expérience. Même un job d’été compte !</Text>
          </View>
        )}
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={() => setSheet({})}
        className="mt-3 h-12 w-full flex-row items-center justify-center gap-1.5 rounded-[14px] border-[1.5px] border-dashed border-brand"
      >
        <Icon name="plus" size={16} strokeWidth={2.4} color={colors.brand.strong} />
        <Text className="text-[13.5px] font-semibold text-brand-strong">Ajouter une expérience</Text>
      </Pressable>
      {sheet && <ExperienceSheet initial={sheet.e} onClose={() => setSheet(null)} onSave={onSave} />}
      {more && (
        <MoreSheet
          items={items}
          sort={sort}
          hidden={hidden}
          onSort={setSortPref}
          onToggle={toggleHidden}
          onClose={() => setMore(false)}
        />
      )}
    </AppPage>
  );
}
