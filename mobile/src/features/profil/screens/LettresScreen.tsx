/**
 * Mockup #29 — Mes lettres de motivation (prototype p29-lettres.js). Création, lecture, édition, duplication,
 * téléchargement. Construit 24/10/2026 (était « bientôt ») : bibliothèque de modèles, menu ⋮ archiver / supprimer
 * (+ vue « archivées »), et adaptation locale à une offre (« démo, à relire » jusqu'au service IA).
 */
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, Share, TextInput, View } from 'react-native';

import { jobsApi } from '@/features/offres/api';
import { getCachedJob } from '@/features/offres/cache';
import { asset } from '@/shared/assets';
import type { Company, Job } from '@/shared/types';
import { AppPage, ProfileAside, useAppColumns } from '@/shared/layout';
import { store } from '@/shared/storage';
import { backgroundSync } from '@/shared/sync';
import { colors } from '@/shared/theme/tokens';
import {
  Button,
  CheckDot,
  Chip,
  cn,
  CompanyLogo,
  Icon,
  IconButton,
  type IconName,
  inputStyle,
  Text,
  toast,
  TopBar,
  typo,
  useBreakpoint,
} from '@/shared/ui';

import { OptionList } from '../components/OptionList';
import { Sheet } from '../components/Sheet';
import { me } from '../profile';
import { profileApi } from '../api';

type Letter = { id: string; title: string; date: string; tags: string[]; color: string; tint: string; text: string };
type Order = 'recent' | 'alpha';
type Action = 'view' | 'edit' | 'duplicate' | 'download';

const INITIAL: Letter[] = [];

type Template = { id: string; name: string; tags: string[]; color: string; tint: string; text: string };
const TEMPLATES: Template[] = [
  {
    id: 'spontanee',
    name: 'Candidature spontanée',
    tags: ['Spontanée', 'Français'],
    color: '#7C4DDB',
    tint: '#F0EAFD',
    text: 'Madame, Monsieur,\n\nVotre entreprise m’inspire par ses projets et ses valeurs, et je souhaite mettre mes compétences à son service.\n\n[Présentez votre parcours en deux phrases.]\n\nJe serais ravi d’échanger avec vous.\n\nCordialement,\n{name}',
  },
  {
    id: 'alternance',
    name: 'Alternance',
    tags: ['Alternance', 'Français'],
    color: '#E8A800',
    tint: '#FFF4CC',
    text: 'Madame, Monsieur,\n\nÀ la recherche d’une alternance pour allier théorie et pratique, je souhaite rejoindre votre équipe.\n\n[Ce que votre formation vous a appris et ce que vous voulez apprendre chez eux.]\n\nCordialement,\n{name}',
  },
  {
    id: 'stage',
    name: 'Stage',
    tags: ['Stage', 'Français'],
    color: '#2F6FE4',
    tint: '#E8F0FE',
    text: 'Madame, Monsieur,\n\nÉtudiant motivé, je recherche un stage qui me permettrait de contribuer concrètement à vos projets.\n\n[Vos atouts en quelques mots.]\n\nCordialement,\n{name}',
  },
  {
    id: 'reconversion',
    name: 'Reconversion',
    tags: ['CDI', 'Français'],
    color: '#16A34A',
    tint: '#E4F7EA',
    text: 'Madame, Monsieur,\n\nEn reconversion vers ce métier qui me passionne, je mets au service de votre équipe mon énergie et mes acquis.\n\n[Ce que votre expérience passée apporte à ce nouveau rôle.]\n\nCordialement,\n{name}',
  },
  {
    id: 'english',
    name: 'Cover letter (EN)',
    tags: ['CDI', 'Anglais'],
    color: '#0F766E',
    tint: '#DEF4F1',
    text: 'Dear Hiring Manager,\n\nI am excited to apply for this role and to bring my skills to your team.\n\n[Two sentences about your background.]\n\nBest regards,\n{name}',
  },
];

const ACTIONS: [IconName, string, Action, number][] = [
  ['eye', 'Voir', 'view', 0.8],
  ['pencil', 'Modifier', 'edit', 1],
  ['copy', 'Dupliquer', 'duplicate', 1],
  ['download', 'Télécharger', 'download', 1.2],
];
const OPTIONS: [IconName, string, string, string][] = [
  ['file-plus', 'Créer une nouvelle lettre', 'Partez d’un modèle ou de votre profil.', 'create'],
  ['sparkles', 'Adapter une lettre avec l’IA', 'Personnalisez une lettre pour une offre précise.', 'ai'],
  ['folder', 'Modèles de lettres', 'Nos modèles professionnels.', 'templates'],
];
const ORDERS: [Order, string][] = [
  ['recent', 'Plus récente'],
  ['alpha', 'A → Z'],
];

const all = () => store.get<Letter[]>('letters', INITIAL);
const archivedIds = () => store.get<string[]>('lettersArchived', []);
const sorted = (list: Letter[], order: Order) =>
  [...list].sort((a, b) => (order === 'recent' ? b.date.localeCompare(a.date) : a.title.localeCompare(b.title)));
const fmt = (d: string) => new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
const today = () => new Date().toISOString().slice(0, 10);
const newId = () => `l${Date.now()}`;
const fullName = () => {
  const m = me();
  return `${m.firstName} ${m.lastName || ''}`.trim();
};
const jobTitle = (j: Job) => j.short || j.title;
/** Objet entreprise pour CompanyLogo, à partir des champs de l'offre réelle (comme les cartes offres). */
const jobCompany = (j: Job) => ({ name: j.company, logo: (j as { companyLogo?: Company['logo'] }).companyLogo });
/** Local base letter for an offer: real company + matched reasons, nothing invented (demo). */
function adaptedText(j: Job) {
  const compName = j.company || 'l’entreprise';
  const reasons = (j.why || []).slice(0, 2).map((w) => `- ${w}`).join('\n');
  return `Madame, Monsieur,\n\nJe vous adresse ma candidature au poste de ${jobTitle(j)} chez ${compName}.\n\nVotre offre correspond à mon profil :\n${
    reasons || `- Mes compétences (${(j.skills || []).slice(0, 3).join(', ')}) rejoignent vos attentes.`
  }\n\n[À personnaliser : une réalisation concrète qui illustre ces points.]\n\nJe serais ravi d’en discuter lors d’un entretien.\n\nCordialement,\n${fullName()}`;
}

/** Prototype: a .txt download (Blob + <a download>); on a phone, the system share sheet with the text. */
function download(l: Letter) {
  if (Platform.OS !== 'web') return void Share.share({ title: l.title, message: l.text });
  const url = URL.createObjectURL(new Blob([l.text], { type: 'text/plain;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), {
    href: url,
    download: `${l.title.replace(/[^\w-]+/g, '_')}.txt`,
  });
  a.click();
  URL.revokeObjectURL(url);
}

function LetterCard({
  l,
  main,
  archived,
  onMain,
  onMenu,
  onAction,
}: {
  l: Letter;
  main: boolean;
  archived: boolean;
  onMain: () => void;
  onMenu: () => void;
  onAction: (a: Action) => void;
}) {
  const { lg } = useBreakpoint();
  return (
    <View className="rounded-[16px] border border-line bg-white p-3.5">
      <View className="flex-row gap-3">
        <View className="h-12 w-11 shrink-0 items-center justify-center rounded-[8px]" style={{ backgroundColor: l.tint }}>
          <Text className="font-display text-[15px] font-black" style={{ color: l.color }}>
            LM
          </Text>
        </View>
        <View className="min-w-0 flex-1">
          <View className="flex-row items-start justify-between gap-2">
            <Text className="min-w-0 flex-1 text-[13.5px] font-bold leading-tight">{l.title}</Text>
            <View className="shrink-0 flex-row items-center gap-1">
              {main ? (
                <View className="h-6 flex-row items-center gap-1 rounded-full bg-brand-soft px-2">
                  <Icon name="sparkles" size={12} strokeWidth={2} />
                  <Text className="text-[10.5px] font-semibold">Principale</Text>
                </View>
              ) : (
                <Pressable accessibilityRole="button" accessibilityLabel="Définir comme lettre principale" onPress={onMain}>
                  <CheckDot on={false} />
                </Pressable>
              )}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Actions pour ${l.title}`}
                onPress={onMenu}
                className="h-7 w-6 items-center justify-center"
              >
                <Icon name="ellipsis-vertical" size={16} strokeWidth={2} color="#5F6778" />
              </Pressable>
            </View>
          </View>
          <Text className="text-[11.5px] text-muted">Dernière modification : {fmt(l.date)}</Text>
          <View className="mt-1.5 flex-row flex-wrap gap-1.5">
            {l.tags.map((t) => (
              <Chip key={t} className="h-[22px] px-2" textClassName="text-[10.5px]">
                {t}
              </Chip>
            ))}
            {archived ? (
              <View className="h-[22px] flex-row items-center gap-1 rounded-full bg-field px-2">
                <Icon name="archive" size={12} strokeWidth={2.2} color="#5F6778" />
                <Text className="text-[10.5px] font-semibold text-muted">Archivée</Text>
              </View>
            ) : null}
          </View>
          <Text numberOfLines={1} className="mt-1.5 text-[11.5px] text-muted">
            {l.text.replace(/\n+/g, ' ')}
          </Text>
        </View>
      </View>
      <View className={cn('mt-3 flex-row gap-1.5', lg && 'justify-end gap-2')}>
        {ACTIONS.map(([ic, lab, a, fr]) => (
          <Pressable
            key={a}
            accessibilityRole="button"
            onPress={() => onAction(a)}
            className={cn(
              'h-9 min-w-0 flex-row items-center justify-center gap-1 rounded-[10px] border border-line',
              lg && 'gap-1.5 px-3.5',
            )}
            style={lg ? undefined : { flexGrow: fr, flexBasis: 0 }}
          >
            <Icon name={ic} size={14} strokeWidth={2} />
            <Text numberOfLines={1} className="text-[11.5px] font-medium">
              {lab}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** Reading (read-only, grey) or editing sheet: bottom sheet on phones, centred dialog from 768 px. */
function LetterSheet({
  letter,
  editable,
  onClose,
  onSave,
}: {
  letter: Letter;
  editable: boolean;
  onClose: () => void;
  onSave: (title: string, text: string) => void;
}) {
  const [title, setTitle] = useState(letter.title);
  const [text, setText] = useState(letter.text);
  const submit = () => {
    if (!title.trim() || !text.trim()) return toast('Titre et contenu requis.', 'warning');
    onSave(title.trim(), text);
  };
  return (
    <Sheet
      title={
        editable ? (
          <TextInput
            value={title}
            onChangeText={setTitle}
            accessibilityLabel="Titre de la lettre"
            className="min-w-0 flex-1 font-display text-[17px] font-bold text-ink"
            style={inputStyle('font-display font-bold')}
          />
        ) : (
          <Text accessibilityRole="header" className="min-w-0 flex-1 font-display text-[17px] font-bold">
            {letter.title}
          </Text>
        )
      }
      onClose={onClose}
    >
      <TextInput
        multiline
        editable={editable}
        value={text}
        onChangeText={setText}
        className={cn('mt-3 w-full rounded-[12px] p-3 text-[13px] text-ink', editable ? 'border border-line' : 'bg-field')}
        style={[inputStyle(), { height: 12 * 13 * 1.625 + 24, lineHeight: 13 * 1.625, textAlignVertical: 'top' }]}
      />
      {editable && (
        <Button className="mt-3" onPress={submit}>
          Enregistrer
        </Button>
      )}
    </Sheet>
  );
}

function MenuRow({ ic, label, onPress, danger }: { ic: IconName; label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className="h-12 flex-row items-center gap-3 rounded-[12px] px-3">
      <Icon name={ic} size={20} strokeWidth={2} />
      <Text className={cn('text-[14px]', danger && 'text-danger')}>{label}</Text>
    </Pressable>
  );
}

/** Adaptation to an offer: AI tailored proposal from real backend + editable preview. */
function AdaptForm({ jobId, onClose, onSave }: { jobId: string; onClose: () => void; onSave: (l: Letter) => void }) {
  const j = getCachedJob(jobId);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState(`Lettre — ${j ? jobTitle(j) : 'Offre'}`);
  const [text, setText] = useState(j ? adaptedText(j) : '');
  const [skills, setSkills] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    profileApi
      .generateAdaptedLetter(jobId)
      .then((res) => {
        if (!active) return;
        if (res.title) setTitle(res.title);
        if (res.content) setText(res.content);
        if (res.highlighted_skills) setSkills(res.highlighted_skills);
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        console.log('[LettresScreen] AI fallback to local template:', err?.message);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [jobId]);

  const submit = async () => {
    if (!title.trim() || !text.trim()) return toast('Titre et contenu requis.', 'warning');
    const newL: Letter = {
      id: newId(),
      title: title.trim(),
      date: today(),
      tags: [j?.contract || 'CDI', 'Ciblée IA'],
      color: '#7C4DDB',
      tint: '#F0EAFD',
      text,
    };
    onSave(newL);
    try {
      await profileApi.createLetter({ title: title.trim(), content: text, job: jobId });
    } catch (err) {
      console.warn('[LettresScreen] Failed to save letter to backend:', err);
    }
  };

  return (
    <Sheet
      title={
        <TextInput
          value={title}
          onChangeText={setTitle}
          accessibilityLabel="Titre"
          className="min-w-0 flex-1 font-display text-[16px] font-bold text-ink"
          style={inputStyle('font-display font-bold')}
        />
      }
      onClose={onClose}
    >
      <View className="mt-1 flex-row items-center gap-1 self-start rounded-full bg-brand-soft px-2.5 py-1">
        <Icon name="sparkles" size={14} strokeWidth={2.2} />
        <Text className="text-[11.5px] font-semibold">
          {loading ? 'Génération IA en cours...' : 'Adaptée par l’IA de Kenno à l’offre'}
        </Text>
      </View>
      {skills.length > 0 && (
        <View className="mt-2 flex-row flex-wrap gap-1">
          {skills.map((s) => (
            <Chip key={s} className="h-6 px-2" textClassName="text-[11px]">
              {s}
            </Chip>
          ))}
        </View>
      )}
      {loading ? (
        <View className="items-center justify-center py-12">
          <ActivityIndicator size="small" color={colors.brand.strong} />
          <Text className="mt-2 text-[12px] text-muted">Création de votre lettre sur mesure...</Text>
        </View>
      ) : (
        <TextInput
          multiline
          value={text}
          onChangeText={setText}
          className="mt-3 w-full rounded-[12px] border border-line p-3 text-[13px] text-ink"
          style={[inputStyle(), { height: 12 * 13 * 1.625 + 24, lineHeight: 13 * 1.625, textAlignVertical: 'top' }]}
        />
      )}
      <Button className="mt-3" onPress={submit} disabled={loading}>
        Enregistrer la lettre
      </Button>
    </Sheet>
  );
}

type SheetState =
  | { kind: 'letter'; id: string; editable: boolean }
  | { kind: 'menu'; id: string }
  | { kind: 'options' }
  | { kind: 'templates' }
  | { kind: 'adaptPick' }
  | { kind: 'adaptForm'; jobId: string }
  | null;

export function LettresScreen() {
  const { bar } = useAppColumns('narrow');
  const [letters, setLetters] = useState(all);
  const [archived, setArchived] = useState<string[]>(archivedIds);
  const [order, setOrder] = useState(() => store.get<Order>('lettersOrder', 'recent'));
  const [mainId, setMainId] = useState(() => store.get('mainLetter', ''));
  const [view, setView] = useState<'active' | 'archived'>('active');
  const [sheet, setSheet] = useState<SheetState>(null);
  const [orderOpen, setOrderOpen] = useState(false);
  const [realJobs, setRealJobs] = useState<Job[]>([]);
  const save = (next: Letter[]) => setLetters(store.set('letters', next));
  const openId = sheet?.kind === 'letter' ? sheet.id : sheet?.kind === 'menu' ? sheet.id : undefined;
  const open = letters.find((l) => l.id === openId);
  const shown = sorted(
    letters.filter((l) => (view === 'archived' ? archived.includes(l.id) : !archived.includes(l.id))),
    order,
  );
  const archN = letters.filter((l) => archived.includes(l.id)).length;

  useEffect(() => {
    let active = true;
    jobsApi
      .getLatestJobs()
      .then((res) => {
        if (active && Array.isArray(res) && res.length > 0) setRealJobs(res);
      })
      .catch(() => {});
    profileApi
      .getLetters()
      .then((backendLetters) => {
        if (!active) return;
        const mapped: Letter[] = (backendLetters || []).map((b, i) => ({
          id: b.id,
          title: b.title,
          date: b.created_at ? b.created_at.slice(0, 10) : today(),
          tags: [b.job ? 'Ciblée IA' : 'Générale', 'Français'],
          color: ['#7C4DDB', '#E8A800', '#2F6FE4', '#16A34A'][i % 4],
          tint: ['#F0EAFD', '#FFF4CC', '#E8F0FE', '#E4F7EA'][i % 4],
          text: b.content,
        }));
        setLetters(mapped);
        store.set('letters', mapped);
      })
      .catch((err) => {
        console.log('[LettresScreen] Offline or guest mode, using cached letters:', err?.message);
      });
    return () => {
      active = false;
    };
  }, []);

  const onAction = (l: Letter, a: Action) => {
    if (a === 'view' || a === 'edit') return setSheet({ kind: 'letter', id: l.id, editable: a === 'edit' });
    if (a === 'download') return download(l);
    save([...letters, { ...l, id: newId(), title: `${l.title} (copie)`, date: today() }]);
    toast('Lettre dupliquée.', 'success');
  };
  const create = async () => {
    const l: Letter = {
      id: newId(),
      title: 'Nouvelle lettre de motivation',
      date: today(),
      tags: ['Brouillon'],
      color: '#7C4DDB',
      tint: '#F0EAFD',
      text: `Madame, Monsieur,\n\n[Pourquoi cette entreprise ?]\n\n[Ce que vous apportez]\n\nCordialement,\n${fullName()}`,
    };
    save([l, ...letters]);
    setSheet({ kind: 'letter', id: l.id, editable: true });
    try {
      const created = await profileApi.createLetter({ title: l.title, content: l.text });
      l.id = created.id;
    } catch (err) {
      console.warn('[LettresScreen] Error creating letter on backend:', err);
    }
  };
  const option = (a: string) => {
    if (a === 'create') return create();
    if (a === 'templates') return setSheet({ kind: 'templates' });
    if (a === 'ai') return setSheet({ kind: 'adaptPick' });
  };
  const toggleArchive = (id: string) => {
    const next = archived.includes(id) ? archived.filter((x) => x !== id) : [...archived, id];
    setArchived(store.set('lettersArchived', next));
    setSheet(null);
    toast(next.includes(id) ? 'Lettre archivée.' : 'Lettre désarchivée.', 'success');
  };
  const remove = async (l: Letter) => {
    save(letters.filter((x) => x.id !== l.id));
    setArchived(store.set('lettersArchived', archived.filter((x) => x !== l.id)));
    setSheet(null);
    toast('Lettre supprimée.', 'success');
    try {
      await profileApi.deleteLetter(l.id);
    } catch (err) {
      console.warn('[LettresScreen] Error deleting letter from backend:', err);
    }
  };
  const applyTemplate = async (t: Template) => {
    const l: Letter = {
      id: newId(),
      title: t.name,
      date: today(),
      tags: t.tags,
      color: t.color,
      tint: t.tint,
      text: t.text.replace(/\{name\}/g, fullName()),
    };
    save([l, ...letters]);
    setSheet({ kind: 'letter', id: l.id, editable: true });
    try {
      const created = await profileApi.createLetter({ title: l.title, content: l.text });
      l.id = created.id;
    } catch (err) {
      console.warn('[LettresScreen] Error creating template letter on backend:', err);
    }
  };

  return (
    <AppPage
      aside={<ProfileAside />}
      width="narrow"
      header={
        <View style={{ paddingHorizontal: bar }}>
          <TopBar
            crumbs={[['Accueil', '/accueil'], ['Mon profil', '/profil'], ['Lettres de motivation']]}
            backTo="/profil"
            right={
              <IconButton soft className="h-9 w-9" accessibilityLabel="Options" onPress={() => setSheet({ kind: 'options' })}>
                <Icon name="ellipsis-vertical" size={20} strokeWidth={2} />
              </IconButton>
            }
          />
        </View>
      }
    >
      <Text accessibilityRole="header" className={`${typo.page} text-[25px]`}>
        Mes lettres de motivation
      </Text>
      <Text className="mt-1 text-[13.5px] leading-snug text-muted">
        Vos lettres, prêtes à dégainer pour chaque candidature.
      </Text>

      {view === 'archived' ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => setView('active')}
          className="mt-4 h-10 flex-row items-center justify-center gap-2 rounded-[12px] border border-line"
        >
          <Icon name="arrow-left" size={16} strokeWidth={2} />
          <Text className="text-[13px] font-medium">Retour aux lettres actives</Text>
        </Pressable>
      ) : (
        <View className="relative mt-4 overflow-hidden rounded-[18px] bg-brand-softer p-4 pr-[120px]">
          <View className="h-10 w-10 items-center justify-center rounded-full bg-brand-soft">
            <Icon name="sparkles" size={20} strokeWidth={2} />
          </View>
          <Text className="mt-2 text-[14px] font-bold leading-tight">Une lettre sur mesure</Text>
          <Text className="mt-1 text-[11.5px] leading-snug text-muted">
            On prépare une base à partir de votre profil, vous la personnalisez.
          </Text>
          <Button
            variant="pill"
            className="mt-3 h-9 self-start px-4"
            textClassName="text-[12.5px]"
            left={<Icon name="sparkles" size={16} strokeWidth={2} />}
            onPress={create}
          >
            Créer une nouvelle lettre
          </Button>
          <View className="absolute bottom-2 right-2 h-[100px] w-[112px]" style={{ mixBlendMode: 'multiply' }}>
            <Image source={asset('assets/illu/letter.png')} contentFit="contain" className="h-full w-full" />
          </View>
        </View>
      )}

      <View className="mt-5 flex-row items-center justify-between" style={{ zIndex: 10 }}>
        <Text accessibilityRole="header" className="font-display text-[18px] font-bold">
          {view === 'archived' ? 'Lettres archivées' : 'Mes lettres'}{' '}
          <Text className="font-display text-[18px] font-bold text-muted">({shown.length})</Text>
        </Text>
        {view === 'active' && (
          <View className="flex-row items-center gap-2">
            <Text className="text-[12px] text-muted">Trier par</Text>
            <View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Trier par"
                onPress={() => setOrderOpen(!orderOpen)}
                className="h-8 flex-row items-center gap-1 rounded-full border border-line bg-white px-3"
              >
                <Text className="text-[12px] font-medium">{ORDERS.find((o) => o[0] === order)?.[1]}</Text>
                <Icon name="chevron-down" size={14} strokeWidth={2.2} />
              </Pressable>
              {orderOpen && (
                <View
                  className="absolute right-0 top-full mt-1 w-[150px] overflow-hidden rounded-[12px] border border-line bg-white py-1"
                  style={{ boxShadow: '0 8px 24px rgba(17,17,17,0.12)' }}
                >
                  {ORDERS.map(([id, label]) => (
                    <Pressable
                      key={id}
                      accessibilityRole="menuitem"
                      accessibilityState={{ selected: id === order }}
                      onPress={() => (setOrder(store.set('lettersOrder', id)), setOrderOpen(false))}
                      className={cn('min-h-9 justify-center px-3', id === order && 'bg-brand-softer')}
                    >
                      <Text className={cn('text-[12.5px]', id === order && 'font-semibold')}>{label}</Text>
                    </Pressable>
                  ))}
                </View>
              )}
            </View>
          </View>
        )}
      </View>
      <View className="mt-3 gap-3">
        {shown.length ? (
          shown.map((l) => (
            <LetterCard
              key={l.id}
              l={l}
              main={l.id === mainId}
              archived={archived.includes(l.id)}
              onMain={() => (setMainId(store.set('mainLetter', l.id)), toast('Lettre principale mise à jour.', 'success'))}
              onMenu={() => setSheet({ kind: 'menu', id: l.id })}
              onAction={(a) => onAction(l, a)}
            />
          ))
        ) : (
          <View className="rounded-[16px] border border-dashed border-line p-6">
            <Text className="text-center text-[13px] text-muted">
              {view === 'archived' ? 'Aucune lettre archivée.' : 'Aucune lettre. Créez-en une, elle se sentira moins seule.'}
            </Text>
          </View>
        )}
      </View>

      {view === 'active' && (
        <>
          <Text accessibilityRole="header" className="mt-5 font-display text-[18px] font-bold">
            Options complémentaires
          </Text>
          <OptionList items={OPTIONS} onPress={option} />
        </>
      )}

      {/* --------------------------------------------------------------- sheets */}
      {sheet?.kind === 'letter' && open && (
        <LetterSheet
          letter={open}
          editable={sheet.editable}
          onClose={() => setSheet(null)}
          onSave={(title, text) => {
            save(letters.map((l) => (l.id === open.id ? { ...l, title, text, date: today() } : l)));
            setSheet(null);
            toast('Lettre enregistrée.', 'success');
            if (/^[0-9a-f-]{36}$/i.test(open.id)) {
              void backgroundSync(profileApi.updateLetter(open.id, { title, body: text }), 'Lettre');
            }
          }}
        />
      )}

      {sheet?.kind === 'menu' && open && (
        <Sheet title={open.title} maxWidth={420} onClose={() => setSheet(null)}>
          <View className="mt-2">
            <MenuRow ic="eye" label="Voir" onPress={() => setSheet({ kind: 'letter', id: open.id, editable: false })} />
            <MenuRow ic="pencil" label="Modifier" onPress={() => setSheet({ kind: 'letter', id: open.id, editable: true })} />
            {mainId === open.id ? null : (
              <MenuRow
                ic="sparkles"
                label="Définir comme principale"
                onPress={() => (setMainId(store.set('mainLetter', open.id)), setSheet(null), toast('Lettre principale mise à jour.', 'success'))}
              />
            )}
            <MenuRow
              ic={archived.includes(open.id) ? 'rotate-ccw' : 'archive'}
              label={archived.includes(open.id) ? 'Désarchiver' : 'Archiver'}
              onPress={() => toggleArchive(open.id)}
            />
            <MenuRow ic="trash-2" label="Supprimer" danger onPress={() => remove(open)} />
          </View>
        </Sheet>
      )}

      {sheet?.kind === 'options' && (
        <Sheet title="Options" maxWidth={420} onClose={() => setSheet(null)}>
          <View className="mt-2">
            <MenuRow
              ic="archive"
              label={`Lettres archivées (${archN})`}
              onPress={() => (setView('archived'), setSheet(null))}
            />
          </View>
        </Sheet>
      )}

      {sheet?.kind === 'templates' && (
        <Sheet title="Modèles de lettres" maxWidth={560} onClose={() => setSheet(null)}>
          <Text className="mt-1 text-[12.5px] text-muted">
            Partez d’un modèle, puis personnalisez-le. Votre nom est déjà rempli.
          </Text>
          <View className="mt-3 gap-2.5">
            {TEMPLATES.map((t) => (
              <View key={t.id} className="flex-row items-start gap-3 rounded-[14px] border border-line p-3">
                <View className="h-11 w-10 shrink-0 items-center justify-center rounded-[8px]" style={{ backgroundColor: t.tint }}>
                  <Text className="font-display text-[13px] font-black" style={{ color: t.color }}>
                    LM
                  </Text>
                </View>
                <View className="min-w-0 flex-1">
                  <Text className="text-[13.5px] font-bold">{t.name}</Text>
                  <Text numberOfLines={2} className="mt-0.5 text-[11.5px] leading-snug text-muted">
                    {t.text.replace(/\{name\}/g, fullName()).replace(/\n+/g, ' ')}
                  </Text>
                </View>
                <Button variant="pill" className="h-9 shrink-0 self-center px-3" textClassName="text-[12px]" onPress={() => applyTemplate(t)}>
                  Utiliser
                </Button>
              </View>
            ))}
          </View>
        </Sheet>
      )}

      {sheet?.kind === 'adaptPick' && (
        <Sheet title="Adapter à une offre" maxWidth={560} onClose={() => setSheet(null)}>
          <Text className="mt-1 text-[12.5px] text-muted">
            Choisissez l’offre : Kenno rédige une base avec le nom de l’entreprise et vos points forts. Vous relisez tout.
          </Text>
          <View className="mt-3 gap-2">
            {realJobs.length === 0 ? (
              <Text className="py-6 text-center text-[13px] text-muted">Aucune offre à adapter pour l’instant. Explorez les offres, puis revenez ici.</Text>
            ) : (
              [...realJobs]
                .sort((a, b) => (b.match ?? -1) - (a.match ?? -1))
                .slice(0, 12)
                .map((j) => (
                  <Pressable
                    key={j.id}
                    accessibilityRole="button"
                    onPress={() => setSheet({ kind: 'adaptForm', jobId: j.id })}
                    className="flex-row items-center gap-3 rounded-[14px] border border-line p-2.5"
                  >
                    <CompanyLogo company={jobCompany(j)} size={40} />
                    <View className="min-w-0 flex-1">
                      <Text numberOfLines={1} className="text-[13.5px] font-semibold">
                        {jobTitle(j)}
                      </Text>
                      <Text numberOfLines={1} className="text-[11.5px] text-muted">
                        {j.company} • {j.city}
                      </Text>
                    </View>
                    {typeof j.match === 'number' ? (
                      <View className="rounded-full bg-brand-soft px-2 py-0.5">
                        <Text className="text-[11px] font-semibold">{j.match} %</Text>
                      </View>
                    ) : null}
                  </Pressable>
                ))
            )}
          </View>
        </Sheet>
      )}

      {sheet?.kind === 'adaptForm' && (
        <AdaptForm
          jobId={sheet.jobId}
          onClose={() => setSheet(null)}
          onSave={(l) => {
            save([l, ...letters]);
            setSheet(null);
            toast('Lettre adaptée enregistrée : relisez-la avant de postuler.', 'success');
          }}
        />
      )}
    </AppPage>
  );
}
