/**
 * Formation (sans maquette, dessiné comme #28 Expériences — prototype p47-formation.js) : diplômes et études,
 * liste + ajout / modification / suppression / duplication. Gardé sur l'appareil (store `education`).
 */
import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { InlineDatePicker, openMonthPicker } from '@/features/onboarding/components/pickDate';
import { AppPage, ctaButton, ProfileAside, useAppColumns } from '@/shared/layout';
import { store } from '@/shared/storage';
import { backgroundSync } from '@/shared/sync';
import { colors } from '@/shared/theme/tokens';
import {
  Button,
  cn,
  confirm,
  Icon,
  type IconName,
  inputStyle,
  OutlineField,
  PressField,
  SelectField,
  Text,
  toast,
  TopBar,
  typo,
  useBreakpoint,
} from '@/shared/ui';

import { profileApi } from '../api';
import { Sheet } from '../components/Sheet';

export type Education = {
  id: string;
  degree: string;
  school: string;
  field: string;
  level: string;
  place: string;
  start: string;
  end: string;
  text: string;
};

export const LEVELS = [
  'Bac',
  'Bac+2 (BTS, DUT)',
  'Bac+3 (Licence, Bachelor)',
  'Bac+5 (Master, Ingénieur)',
  'Doctorat',
  'Certification',
  'Autre',
];
const INITIAL: Education[] = [];
const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const ACTIONS: [IconName, string, 'edit' | 'delete' | 'duplicate'][] = [
  ['pencil', 'Modifier', 'edit'],
  ['trash-2', 'Supprimer', 'delete'],
  ['copy', 'Dupliquer', 'duplicate'],
];

/** Fresh id for a new item (module-level: Date.now() is impure inside a component). */
const newId = () => `f${Date.now()}`;
/** The candidate's studies (normalized for safety); read by the profile overview. */
export const list = (): Education[] => {
  const raw = store.get<any[]>('education', INITIAL) || [];
  return raw.map((f, i) => ({
    id: String(f.id || `edu-${i}`),
    degree: f.degree || f.title || 'Formation',
    school: f.school || f.school_or_field || 'Établissement',
    field: f.field || '',
    level: f.level || LEVELS[3],
    place: f.place || f.city || 'France',
    start: f.start || (f.year ? `${String(f.year).slice(0, 4)}-09` : '2022-09'),
    end: f.end === 'En cours' ? '' : f.end || '',
    text: f.text || f.mention || f.description || '',
  }));
};

function fmt(ym: string) {
  if (!ym || ym === 'En cours') return 'En cours';
  const parts = String(ym).split('-').map(Number);
  const y = parts[0];
  const m = parts[1];
  if (!y || Number.isNaN(y)) return String(ym);
  const monthLabel = m && m >= 1 && m <= 12 ? MONTHS[m - 1].replace(/^./, (c) => c.toUpperCase()) : 'Sept.';
  return `${monthLabel} ${y}`;
}

function EducationCard({ f, onAction }: { f: Education; onAction: (a: 'edit' | 'delete' | 'duplicate') => void }) {
  const { lg } = useBreakpoint();
  return (
    <View className="rounded-[16px] border border-line bg-white p-3.5">
      <View className="flex-row gap-3">
        <View className="h-[46px] w-[46px] shrink-0 items-center justify-center rounded-[10px] bg-brand-soft">
          <Icon name="graduation-cap" size={24} strokeWidth={1.9} />
        </View>
        <View className="min-w-0 flex-1">
          <View className="flex-row items-start justify-between gap-2">
            <Text className="min-w-0 flex-1 text-[14px] font-bold leading-tight">{f.degree}</Text>
            {f.end ? null : (
              <View className="shrink-0 rounded-full bg-brand-soft px-2 py-0.5">
                <Text className="text-[10.5px] font-semibold">En cours</Text>
              </View>
            )}
          </View>
          <Text className="text-[12px] text-muted">{f.school}</Text>
          <View className="mt-0.5 flex-row items-center gap-1">
            <Icon name="map-pin" size={14} strokeWidth={2} color={colors.muted} />
            <Text className="text-[11.5px] text-muted">
              {f.place} • {f.level}
            </Text>
          </View>
          <View className="flex-row items-center gap-1">
            <Icon name="calendar" size={14} strokeWidth={2} />
            <Text className="text-[11.5px]">
              {fmt(f.start)} – {fmt(f.end)}
              {f.field ? <Text className="text-[11.5px] text-muted"> • {f.field}</Text> : null}
            </Text>
          </View>
          {f.text ? (
            <Text numberOfLines={2} className="mt-1.5 text-[12px] leading-snug text-muted">
              {f.text}
            </Text>
          ) : null}
        </View>
      </View>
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
      </View>
    </View>
  );
}

type Draft = Education;

/** Bottom sheet (phones) / centred dialog (≥ 768 px) with the education form. */
function EducationSheet({
  initial,
  onClose,
  onSave,
}: {
  initial?: Education;
  onClose: () => void;
  onSave: (f: Education) => void;
}) {
  const [d, setD] = useState<Draft>(() => ({
    id: initial?.id || '',
    degree: initial?.degree || '',
    school: initial?.school || '',
    field: initial?.field || '',
    level: initial?.level || LEVELS[3],
    place: initial?.place || 'Paris, France',
    start: initial?.start || '',
    end: initial?.end || '',
    text: initial?.text || '',
  }));
  const [error, setError] = useState('');
  const [iosPick, setIosPick] = useState<'start' | 'end' | null>(null);
  const set = (k: keyof Draft) => (v: string) => setD((x) => ({ ...x, [k]: v }));
  const pick = (k: 'start' | 'end') => {
    if (!openMonthPicker(d[k], (ym) => set(k)(ym))) setIosPick(k);
  };

  const submit = () => {
    const err = !d.degree.trim()
      ? 'L’intitulé est requis.'
      : !d.school.trim()
        ? 'L’établissement est requis.'
        : !d.start
          ? 'La date de début est requise.'
          : d.end && d.end < d.start
            ? 'La fin ne peut pas précéder le début.'
            : '';
    setError(err);
    if (err) return;
    onSave({
      id: d.id || newId(),
      degree: d.degree.trim(),
      school: d.school.trim(),
      field: d.field.trim(),
      level: d.level,
      place: d.place.trim(),
      start: d.start,
      end: d.end,
      text: d.text.trim(),
    });
  };

  return (
    <Sheet title={d.id ? 'Modifier la formation' : 'Nouvelle formation'} onClose={onClose}>
      <View className="mt-3 gap-2.5">
        <OutlineField label="Diplôme ou intitulé *" value={d.degree} onChangeText={set('degree')} autoFocus />
        <OutlineField label="Établissement *" value={d.school} onChangeText={set('school')} />
        <View className="flex-row gap-2.5">
          <View className="min-w-0 flex-1">
            <OutlineField label="Domaine" value={d.field} onChangeText={set('field')} />
          </View>
          <View className="min-w-0 flex-1">
            <OutlineField label="Lieu" value={d.place} onChangeText={set('place')} />
          </View>
        </View>
        <SelectField label="Niveau" value={d.level} options={LEVELS} onChange={set('level')} />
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
        <Text className="text-[11px] text-muted">Laissez « Fin » vide si la formation est en cours.</Text>
        <View>
          <Text className="mb-1 text-[12px] font-semibold">Description</Text>
          <TextInput
            multiline
            numberOfLines={3}
            value={d.text}
            onChangeText={set('text')}
            className="w-full rounded-[12px] border border-line p-3 text-[13px] text-ink"
            style={[inputStyle(), { height: 3 * 19.5 + 24, lineHeight: 19.5, textAlignVertical: 'top' }]}
          />
        </View>
        {error ? <Text className={typo.error}>{error}</Text> : null}
      </View>
      <Button className="mt-4" onPress={submit}>
        {d.id ? 'Enregistrer' : 'Ajouter la formation'}
      </Button>
    </Sheet>
  );
}

export function FormationScreen() {
  const { md, bar } = useAppColumns('narrow');
  const [items, setItems] = useState(list);
  const [sheet, setSheet] = useState<{ f?: Education } | null>(null);
  const save = (next: Education[]) => setItems(store.set('education', next));

  useEffect(() => {
    let active = true;
    profileApi
      .getEducation()
      .then((backendEdu) => {
        if (!active) return;
        if (Array.isArray(backendEdu) && backendEdu.length > 0) {
          const mapped: Education[] = backendEdu.map((b) => ({
            id: b.id,
            degree: b.degree || 'Formation',
            school: b.school || 'Établissement',
            field: b.field || '',
            level: b.level || LEVELS[3],
            place: b.place || 'France',
            start: b.start || '2022-09',
            end: b.end || '',
            text: b.text || '',
          }));
          setItems(mapped);
          store.set('education', mapped);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const onAction = async (f: Education, a: 'edit' | 'delete' | 'duplicate') => {
    if (a === 'edit') return setSheet({ f });
    if (a === 'duplicate') {
      const copy: Education = { ...f, id: newId(), degree: `${f.degree} (copie)` };
      save([...items, copy]);
      toast('Formation dupliquée : modifiez la copie.', 'success');
      void backgroundSync(profileApi.addEducation(copy), 'Formation');
      return;
    }
    const ok = await confirm({
      icon: 'trash-2',
      title: `Supprimer « ${f.degree} » ?`,
      message: 'Cette formation sera retirée de votre profil.',
      cancelLabel: 'Continuer',
      confirmLabel: 'Supprimer',
    });
    if (!ok) return;
    save(list().filter((x) => x.id !== f.id));
    toast('Formation supprimée.', 'success');
    if (/^[0-9a-f-]{36}$/i.test(f.id)) {
      void backgroundSync(profileApi.deleteEducation(f.id), 'Suppression de la formation');
    }
  };
  const onSave = async (item: Education) => {
    const editing = items.some((x) => x.id === item.id);
    save(editing ? items.map((x) => (x.id === item.id ? item : x)) : [item, ...items]);
    setSheet(null);
    toast(editing ? 'Formation mise à jour.' : 'Formation ajoutée.', 'success');
    try {
      if (editing && /^[0-9a-f-]{36}$/i.test(item.id)) {
        await profileApi.updateEducation(item.id, item);
      } else {
        const created = await profileApi.addEducation(item);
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
          <TopBar crumbs={[['Accueil', '/accueil'], ['Mon profil', '/profil'], ['Formation']]} backTo="/profil" />
        </View>
      }
      bottom={
        <Button
          className={ctaButton(md)}
          onPress={() => router.push('/profil/experiences' as Href)}
        >
          Étape suivante : Expériences →
        </Button>
      }
    >
      <Text accessibilityRole="header" className={`${typo.page} text-[25px]`}>
        Formation
      </Text>
      <Text className="mt-1 text-[13.5px] leading-snug text-muted">
        Vos diplômes et formations : les recruteurs aiment savoir d’où vous venez.
      </Text>

      <View className="mt-5 flex-row items-center justify-between">
        <Text accessibilityRole="header" className="font-display text-[18px] font-bold">
          Mes formations <Text className="font-display text-[18px] font-bold text-muted">({items.length})</Text>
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
        {items.length ? (
          items.map((f) => <EducationCard key={f.id} f={f} onAction={(a) => onAction(f, a)} />)
        ) : (
          <View className="rounded-[16px] border border-dashed border-line p-6">
            <Text className="text-center text-[13px] text-muted">
              Aucune formation. Un diplôme, une certification, un bootcamp : tout compte.
            </Text>
          </View>
        )}
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={() => setSheet({})}
        className="mt-3 h-12 w-full flex-row items-center justify-center gap-1.5 rounded-[14px] border-[1.5px] border-dashed border-brand"
      >
        <Icon name="plus" size={16} strokeWidth={2.4} color={colors.brand.strong} />
        <Text className="text-[13.5px] font-semibold text-brand-strong">Ajouter une formation</Text>
      </Pressable>
      {sheet && <EducationSheet initial={sheet.f} onClose={() => setSheet(null)} onSave={onSave} />}
    </AppPage>
  );
}
