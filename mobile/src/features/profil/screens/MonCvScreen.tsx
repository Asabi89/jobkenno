/**
 * Mockup #26 — Mon CV (prototype p26-mon-cv.js). CV principal, actions, encart IA, liste des CV, options.
 * Construit 24/10/2026 (était « bientôt ») : menu ⋮ (renommer, dupliquer, partager, télécharger, principal,
 * supprimer), galerie de modèles, CV ciblé (proposition locale par règles, « démo, à relire »), aperçu (rendu natif)
 * et téléchargement du CV généré depuis le profil (fichier HTML). Pas de dépendance WebView : l'aperçu est natif.
 */
import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import * as WebBrowser from 'expo-web-browser';
import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, View } from 'react-native';

import { safeCompany } from '@/features/candidature/apply';
import { jobsApi } from '@/features/offres/api';
import { getCachedJob } from '@/features/offres/cache';
import type { Job } from '@/shared/types';
import { AppPage, ctaButton, ProfileAside, useAppColumns } from '@/shared/layout';
import { saveTextFile } from '@/shared/files';
import { store } from '@/shared/storage';
import { colors } from '@/shared/theme/tokens';
import {
  Button,
  CheckDot,
  Chip,
  CompanyLogo,
  Icon,
  IconButton,
  Text,
  TopBar,
  confirm,
  cn,
  toast,
  typo,
  OutlineField,
  type IconName,
} from '@/shared/ui';

import { Sheet } from '../components/Sheet';
import { OptionList } from '../components/OptionList';
import { me } from '../profile';
import { profileApi } from '../api';
import { skillsOf } from './CompetencesScreen';
import { list as experiences } from './ExperiencesScreen';
import { list as studies } from './FormationScreen';

type Cv = {
  id: string;
  name: string;
  date: string;
  size: string;
  lang: string;
  format: string;
  kind?: 'uploaded' | 'generated' | 'targeted';
  localUri?: string;
  target?: string;
  headline?: string;
  template?: string;
};

const INITIAL: Cv[] = [];

/** The candidate's CVs (empty until uploaded or generated). */
export const cvList = () => {
  const stored = store.get<Cv[]>('cvList', INITIAL);
  return (stored || []).filter(
    (c) =>
      c.id !== 'cv1' &&
      c.id !== 'cv2' &&
      c.id !== 'cv3' &&
      c.name !== 'CV_David_Ahouangbo.pdf' &&
      c.name !== 'CV_Alternance_IT.docx' &&
      c.name !== 'CV_International.pdf'
  );
};
/** Fresh id for a new CV (module-level: Date.now() is impure inside a component). */
const newId = () => `cv${Date.now()}`;

type Template = { id: string; name: string; text: string; accent: string };
export const TEMPLATES: Template[] = [
  { id: 'classique', name: 'Classique', text: 'Sobre, une colonne. Passe partout, y compris les logiciels de tri.', accent: '#1F2430' },
  { id: 'moderne', name: 'Moderne', text: 'Bandeau de couleur et colonne latérale pour les compétences.', accent: '#F5C518' },
  { id: 'compact', name: 'Compact', text: 'Tient sur une page : idéal pour une alternance ou un stage.', accent: '#2F6FE4' },
  { id: 'international', name: 'International', text: 'Titres en anglais, sans photo ni date de naissance.', accent: '#16A34A' },
];

const TYPES = ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'];
const ACTIONS: [IconName, string, 'view' | 'edit' | 'download'][] = [
  ['eye', 'Voir', 'view'],
  ['pencil', 'Modifier', 'edit'],
  ['download', 'Télécharger', 'download'],
];
const OPTIONS: [IconName, string, string, string][] = [
  ['pencil', 'Modifier mon CV', 'Éditez le contenu de votre CV directement dans l’app.', 'edit'],
  ['file-plus', 'Créer un nouveau CV', 'Choisissez un modèle et créez un CV pro.', 'create'],
  ['settings', 'Définir comme CV principal', 'Ce CV sera utilisé par défaut pour vos candidatures.', 'main-help'],
];

const esc = (v: unknown) =>
  String(v ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string);
const today = () => new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
const extOf = (name: string) => (name.match(/\.[a-z0-9]+$/i) || [''])[0];
const baseOf = (name: string) => name.slice(0, name.length - extOf(name).length);
const slug = (v: string) =>
  v
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
const jobTitle = (j: Job) => j.short || j.title;

/** What a CV says: the profile (hidden experiences left out), plus the focus of a targeted CV. */
function content(c: Cv) {
  const m = me();
  const off = store.get<string[]>('expHidden', []);
  const job = c.target ? getCachedJob(c.target) : undefined;
  const tech = skillsOf('tech').map(([n]) => n);
  const lead = job
    ? [...job.skills.filter((k) => tech.includes(k)), ...tech.filter((k) => !job.skills.includes(k))]
    : tech;
  return {
    me: m,
    job,
    title: c.headline || (job ? jobTitle(job) : 'Développeur Fullstack'),
    exps: experiences().filter((e) => !off.includes(e.id)),
    studies: studies(),
    tech: lead,
    langs: skillsOf('lang').map(([n, l]) => `${n} (${l.toLowerCase()})`),
    en: c.template === 'international',
  };
}

/** The generated CV as a standalone HTML document (download). */
export function cvDocument(c: Cv) {
  const d = content(c);
  const t = TEMPLATES.find((x) => x.id === c.template) || TEMPLATES[0];
  const h = d.en ? ['Experience', 'Education', 'Skills', 'Languages'] : ['Expérience', 'Formation', 'Compétences', 'Langues'];
  const period = (a: string, b: string) => `${a} – ${b || (d.en ? 'present' : 'aujourd’hui')}`;
  return `<!doctype html><html lang="${d.en ? 'en' : 'fr'}"><head><meta charset="utf-8"><title>${esc(c.name)}</title>
<style>body{font:14px/1.45 system-ui,sans-serif;color:#1F2430;max-width:760px;margin:24px auto;padding:0 24px}
header{border-left:6px solid ${t.accent};padding-left:14px}h1{margin:0;font-size:26px}h2{font-size:15px;text-transform:uppercase;letter-spacing:.06em;border-bottom:2px solid ${t.accent};padding-bottom:4px;margin-top:22px}
.m{color:#6B7280;font-size:13px}.i{margin:10px 0}.i b{display:block}.tags span{display:inline-block;background:#F1F2F4;border-radius:999px;padding:2px 10px;margin:0 6px 6px 0;font-size:12.5px}</style></head>
<body><header><h1>${esc(d.me.firstName)} ${esc(d.me.lastName)}</h1><p><strong>${esc(d.title)}</strong></p>
<p class="m">${esc(d.me.city)}, ${esc(d.me.country)} · ${esc(d.me.email)} · ${esc(d.me.phone)}${d.me.linkedin ? ` · ${esc(d.me.linkedin)}` : ''}</p></header>
<h2>${h[0]}</h2>${d.exps.map((e) => `<div class="i"><b>${esc(e.title)} — ${esc(e.company)}</b><span class="m">${period(e.start, e.end)} · ${esc(e.place)} · ${esc(e.type)}</span><p>${esc(e.text)}</p></div>`).join('')}
<h2>${h[1]}</h2>${d.studies.map((s) => `<div class="i"><b>${esc(s.degree)}</b><span class="m">${esc(s.school)} · ${period(s.start, s.end)}</span></div>`).join('')}
<h2>${h[2]}</h2><p class="tags">${d.tech.map((k) => `<span>${esc(k)}</span>`).join('')}</p>
<h2>${h[3]}</h2><p>${d.langs.map(esc).join(' · ')}</p>
<p class="m" style="margin-top:28px">${d.en ? 'Generated by Kenno from my profile' : 'Généré par Kenno depuis mon profil'} — ${esc(t.name)}</p></body></html>`;
}

function SectionTitle({ accent, children }: { accent: string; children: string }) {
  return (
    <View className="mt-4 border-b-2 pb-1" style={{ borderColor: accent }}>
      <Text className="text-[13px] font-bold uppercase tracking-wide">{children}</Text>
    </View>
  );
}

/** Native preview of the generated CV (mirrors cvDocument, no WebView dependency). */
function CvPreview({ cv }: { cv: Cv }) {
  const d = content(cv);
  const t = TEMPLATES.find((x) => x.id === cv.template) || TEMPLATES[0];
  const h = d.en ? ['Experience', 'Education', 'Skills', 'Languages'] : ['Expérience', 'Formation', 'Compétences', 'Langues'];
  const period = (a: string, b: string) => `${a} – ${b || (d.en ? 'present' : 'aujourd’hui')}`;
  return (
    <ScrollView className="mt-3 h-[60vh] rounded-[14px] border border-line bg-white" contentContainerClassName="p-4">
      <View className="border-l-[6px] pl-3.5" style={{ borderColor: t.accent }}>
        <Text className="font-display text-[22px] font-bold">
          {d.me.firstName} {d.me.lastName}
        </Text>
        <Text className="text-[14px] font-bold">{d.title}</Text>
        <Text className="text-[12px] text-muted">
          {d.me.city}, {d.me.country} · {d.me.email} · {d.me.phone}
        </Text>
      </View>
      <SectionTitle accent={t.accent}>{h[0]}</SectionTitle>
      {d.exps.map((e) => (
        <View key={e.id} className="mt-2.5">
          <Text className="text-[13.5px] font-bold">
            {e.title} — {e.company}
          </Text>
          <Text className="text-[12px] text-muted">
            {period(e.start, e.end)} · {e.place} · {e.type}
          </Text>
          <Text className="mt-0.5 text-[13px]">{e.text}</Text>
        </View>
      ))}
      <SectionTitle accent={t.accent}>{h[1]}</SectionTitle>
      {d.studies.map((s) => (
        <View key={s.id} className="mt-2.5">
          <Text className="text-[13.5px] font-bold">{s.degree}</Text>
          <Text className="text-[12px] text-muted">
            {s.school} · {period(s.start, s.end)}
          </Text>
        </View>
      ))}
      <SectionTitle accent={t.accent}>{h[2]}</SectionTitle>
      <View className="mt-2 flex-row flex-wrap gap-1.5">
        {d.tech.map((k) => (
          <View key={k} className="rounded-full bg-field px-2.5 py-0.5">
            <Text className="text-[12.5px]">{k}</Text>
          </View>
        ))}
      </View>
      <SectionTitle accent={t.accent}>{h[3]}</SectionTitle>
      <Text className="mt-1 text-[13px]">{d.langs.join(' · ')}</Text>
      <Text className="mt-6 text-[12px] text-muted">
        {d.en ? 'Generated by Kenno from my profile' : 'Généré par Kenno depuis mon profil'} — {t.name}
      </Text>
    </ScrollView>
  );
}

/** Dynamic thumbnail for the candidate's main CV (replaces static cv-thumb.png with 'David Ahouangbo'). */
function MainCvThumb({ cv }: { cv: Cv }) {
  const m = me();
  const fullName = [m.firstName, m.lastName].filter(Boolean).join(' ') || 'Mon CV';
  const fmtColor = cv.format === 'DOCX' ? '#2F6FE4' : '#E5484D';
  return (
    <View className="h-[104px] w-[92px] justify-between overflow-hidden rounded-[10px] border border-line bg-[#FAFAFC] p-2">
      <View>
        <View className="flex-row items-center justify-between">
          <View className="h-2 w-7 rounded-full bg-brand" />
          <View className="rounded-[3px] px-1 py-0.5" style={{ backgroundColor: fmtColor }}>
            <Text className="text-[7px] font-black text-white">{cv.format || 'PDF'}</Text>
          </View>
        </View>
        <Text numberOfLines={2} className="mt-1.5 text-[8.5px] font-bold leading-tight text-ink">
          {fullName}
        </Text>
        <Text numberOfLines={1} className="mt-0.5 text-[7px] text-muted">
          {cv.headline || cv.name}
        </Text>
      </View>
      <View className="gap-1">
        <View className="h-1 w-full rounded-full bg-[#E3E6EA]" />
        <View className="h-1 w-[82%] rounded-full bg-[#E3E6EA]" />
        <View className="h-1 w-[90%] rounded-full bg-[#E3E6EA]" />
        <View className="h-1 w-[65%] rounded-full bg-brand/50" />
      </View>
    </View>
  );
}

/** Document icon: grey sheet with the coloured format label at the bottom. */
function FileIcon({ format }: { format: string }) {
  return (
    <View className="h-11 w-10 shrink-0 items-center justify-end rounded-[8px] bg-field pb-1">
      <View className="rounded-[3px] px-1" style={{ backgroundColor: format === 'DOCX' ? '#2F6FE4' : '#E5484D' }}>
        <Text className="text-[8px] font-black text-[#fff]">{format}</Text>
      </View>
    </View>
  );
}

type SheetState =
  | { kind: 'menu'; cv: Cv }
  | { kind: 'rename'; cv: Cv }
  | { kind: 'preview'; cv: Cv }
  | { kind: 'templates' }
  | { kind: 'target' }
  | { kind: 'proposal'; jobId: string }
  | { kind: 'edit' }
  | null;

function MenuRow({ ic, label, onPress, danger }: { ic: IconName; label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className="h-12 flex-row items-center gap-3 rounded-[12px] px-3"
    >
      <Icon name={ic} size={20} strokeWidth={2} />
      <Text className={cn('text-[14px]', danger && 'text-danger')}>{label}</Text>
    </Pressable>
  );
}

export function MonCvScreen() {
  const { md, bar } = useAppColumns('narrow');
  const [list, setList] = useState(cvList);
  const [mainId, setMainId] = useState(() => {
    const m = store.get<string>('mainCv', '');
    return m === 'cv1' || m === 'cv2' || m === 'cv3' ? '' : m;
  });
  const [sheet, setSheet] = useState<SheetState>(null);
  const [renameVal, setRenameVal] = useState('');
  const [renameErr, setRenameErr] = useState('');
  const [headline, setHeadline] = useState('');
  const [fileName, setFileName] = useState('');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [realJobs, setRealJobs] = useState<Job[]>([]);
  const main = list.find((c) => c.id === mainId) || list[0];

  useEffect(() => {
    let active = true;
    profileApi
      .getCVs()
      .then((backendCvs: any[]) => {
        if (!active) return;
        if (backendCvs && backendCvs.length > 0) {
          const mapped: Cv[] = backendCvs.map((b: any) => {
            const rawName = b.file?.name || b.title || b.name || 'Mon_CV.pdf';
            const rawSize = b.file?.size
              ? `${Math.max(1, Math.round(b.file.size / 1024))} Ko`
              : b.size || '—';
            const fmt = (b.file?.format || rawName.split('.').pop() || 'PDF').toUpperCase();
            return {
              id: b.id,
              name: rawName,
              date: b.updated_at ? b.updated_at.slice(0, 10) : b.created_at ? b.created_at.slice(0, 10) : today(),
              size: rawSize,
              lang: b.language === 'en' ? 'Anglais' : 'Français',
              format: fmt === 'DOC' ? 'DOCX' : fmt,
              kind: b.kind || 'uploaded',
              template: b.template || undefined,
              headline: b.headline || undefined,
              target: b.target_job?.id || undefined,
            };
          });
          setList(mapped);
          store.set('cvList', mapped);
          const mainItem = backendCvs.find((b: any) => b.is_main);
          if (mainItem) {
            setMainId(mainItem.id);
            store.set('mainCv', mainItem.id);
          } else {
            setMainId(mapped[0]?.id || '');
            store.set('mainCv', mapped[0]?.id || '');
          }
        } else if (Array.isArray(backendCvs) && backendCvs.length === 0) {
          setList([]);
          store.set('cvList', []);
          setMainId('');
          store.set('mainCv', '');
        }
      })
      .catch((err) => {
        console.log('[MonCvScreen] Offline or guest mode, using cached CVs:', err?.message);
      });

    jobsApi
      .getRecommendedJobs()
      .then((res) => {
        if (!active) return;
        if (res && res.length > 0) {
          setRealJobs(res);
        } else {
          return jobsApi.getLatestJobs().then((latest) => {
            if (active && latest?.length) setRealJobs(latest);
          });
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  const saveList = (next: Cv[]) => setList(store.set('cvList', next));
  const makeMain = async (id: string) => {
    setMainId(store.set('mainCv', id));
    toast('CV principal mis à jour.', 'success');
    try {
      await profileApi.setMainCV(id);
    } catch (err) {
      console.warn('[MonCvScreen] Error setting main CV on backend:', err);
    }
  };
  const add = (entry: Partial<Cv> & { name: string }, msg: string) => {
    saveList([...list, { id: newId(), date: today(), size: '—', lang: 'Français', format: 'PDF', ...entry }]);
    setSheet(null);
    toast(msg, 'success');
  };
  const openPreview = async (c: Cv) => {
    // CV généré depuis le profil : aperçu natif (rendu dans la feuille).
    if (c.kind !== 'uploaded' && c.template) {
      setSheet({ kind: 'preview', cv: c });
      return;
    }
    // CV fichier : on récupère l'URL réelle puis on affiche le document EN PLEIN ÉCRAN
    // (navigateur in-app sur mobile, iframe plein écran sur web) — pas de bouton « télécharger / ouvrir ».
    let url = c.localUri || null;
    try {
      const res = await profileApi.getCVFileUrl(c.id, false);
      if (res?.url) url = res.url;
    } catch (err) {
      console.warn('[MonCvScreen] Impossible de récupérer l’URL du fichier :', err);
    }
    if (!url) {
      toast('Aperçu indisponible : réimportez le fichier de ce CV.', 'warning');
      return;
    }
    if (Platform.OS === 'web') {
      setPreviewUrl(url);
      setSheet({ kind: 'preview', cv: c });
    } else {
      await WebBrowser.openBrowserAsync(url, { presentationStyle: WebBrowser.WebBrowserPresentationStyle.FULL_SCREEN });
    }
  };
  const download = async (c: Cv) => {
    if (c.kind === 'uploaded' || !c.template) {
      try {
        const res = await profileApi.getCVFileUrl(c.id, true);
        if (res?.url) {
          if (Platform.OS === 'web' && typeof window !== 'undefined') {
            window.open(res.url, '_blank');
          } else {
            await Linking.openURL(res.url);
          }
          toast('Téléchargement de votre fichier CV original.', 'success');
          return;
        }
      } catch {}
    }
    if (c.localUri) {
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.open(c.localUri, '_blank');
      } else {
        await Linking.openURL(c.localUri);
      }
      toast('Ouverture de votre fichier CV.', 'success');
      return;
    }
    await saveTextFile(`${baseOf(c.name)}.html`, cvDocument(c), 'text/html', {
      uti: 'public.html',
      dialogTitle: 'Télécharger mon CV',
    });
    toast('CV téléchargé.', 'success');
  };
  const share = async (c: Cv) => {
    try {
      const link = await profileApi.createCVShareLink(c.id);
      await Clipboard.setStringAsync(link.url);
      setSheet(null);
      toast('Lien de partage copié. Valable 30 jours, révocable à tout moment.', 'success');
    } catch {
      toast('Impossible de créer le lien : importez d’abord ce CV comme fichier.', 'error');
    }
  };
  const remove = async (c: Cv) => {
    if (mainId === c.id)
      return toast('Impossible de supprimer le CV principal. Choisissez-en un autre d’abord.', 'error');
    const ok = await confirm({
      icon: 'trash-2',
      title: `Supprimer ${c.name} ?`,
      message: 'Ce CV sera retiré de votre liste.',
      cancelLabel: 'Continuer',
      confirmLabel: 'Supprimer',
    });
    if (ok) {
      saveList(list.filter((x) => x.id !== c.id));
      setSheet(null);
      toast('CV supprimé.', 'success');
      try {
        await profileApi.deleteCV(c.id);
      } catch (err) {
        console.warn('[MonCvScreen] Error deleting CV on backend:', err);
      }
    }
  };
  const duplicate = async (c: Cv) => {
    add({ ...c, name: `${baseOf(c.name)}_copie${extOf(c.name)}` }, 'CV dupliqué.');
    try {
      await profileApi.duplicateCV(c.id);
    } catch (err) {
      console.warn('[MonCvScreen] Error duplicating CV on backend:', err);
    }
  };
  const openRename = (c: Cv) => {
    setRenameVal(baseOf(c.name));
    setRenameErr('');
    setSheet({ kind: 'rename', cv: c });
  };
  const submitRename = async (c: Cv) => {
    const v = renameVal.trim().replace(/[\\/:*?"<>|]/g, '');
    const err = !v
      ? 'Le nom est requis.'
      : list.some((x) => x.id !== c.id && x.name === v + extOf(c.name))
        ? 'Un autre CV porte déjà ce nom.'
        : '';
    setRenameErr(err);
    if (err) return;
    const newFullName = v + extOf(c.name);
    saveList(list.map((x) => (x.id === c.id ? { ...x, name: newFullName } : x)));
    setSheet(null);
    toast('CV renommé.', 'success');
    try {
      await profileApi.updateCV(c.id, { title: v });
    } catch {
      // ignore if offline
    }
  };
  const applyTemplate = async (tpl: Template) => {
    const m = me();
    const title = `CV_${slug(m.firstName)}_${tpl.name}.pdf`;
    try {
      const created = await profileApi.generateCVFromProfile({
        template: (tpl.id === 'compact' ? 'minimal' : tpl.id === 'modern' ? 'modern' : 'classic') as any,
        title,
        language: tpl.id === 'international' ? 'en' : 'fr',
      });
      if (created?.id) {
        const next: Cv = {
          id: String(created.id),
          name: (created as any).title || title,
          date: today(),
          size: '45 Ko',
          lang: tpl.id === 'international' ? 'Anglais' : 'Français',
          format: 'PDF',
          template: tpl.id,
          kind: 'generated',
        };
        saveList([next, ...list]);
        setSheet(null);
        toast(`CV « ${tpl.name} » généré depuis votre profil.`, 'success');
        return;
      }
    } catch {
      // fallback local
    }
    add(
      { name: title, template: tpl.id, lang: tpl.id === 'international' ? 'Anglais' : 'Français' },
      `CV « ${tpl.name} » créé depuis votre profil.`,
    );
  };
  const saveTarget = async (jobId: string) => {
    const j = realJobs.find((x) => x.id === jobId) || getCachedJob(jobId);
    const name = /\.pdf$/i.test(fileName.trim()) ? fileName.trim() : `${fileName.trim() || 'CV_cible'}.pdf`;
    add({ name, target: jobId, headline: headline.trim() || (j ? jobTitle(j) : 'Profil') }, 'CV ciblé créé : relisez-le avant de postuler.');
    try {
      await profileApi.generateCVFromProfile({
        template: 'modern',
        title: name.replace(/\.pdf$/i, ''),
        headline: headline.trim() || (j ? jobTitle(j) : ''),
        job_id: jobId,
      });
    } catch (err) {
      console.warn('[MonCvScreen] Error generating targeted CV on backend:', err);
    }
  };

  const upload = async () => {
    try {
      const f = await profileApi.pickCvFile();
      if (!f) return;
      const ext = (f.name.split('.').pop() || '').toUpperCase();
      if (!['PDF', 'DOCX', 'DOC', 'TXT'].includes(ext)) {
        return toast('Formats acceptés : PDF, DOCX, DOC ou TXT.', 'error');
      }
      if ((f.size ?? 0) > 10 * 1024 * 1024) {
        return toast('10 Mo maximum.', 'error');
      }

      toast('Analyse et import du CV en cours...', 'info');
      try {
        const resp = await profileApi.extractCV({
          uri: f.uri,
          name: f.name,
          type: f.mimeType || 'application/pdf',
          file: f.file,
        });

        // Synchronisation globale du profil
        await profileApi.syncAllProfileToStore().catch(() => {});

        const updatedList = cvList();
        setList(updatedList);
        const nextMainId = store.get<string>('mainCv', resp?.cv?.id ? String(resp.cv.id) : updatedList[0]?.id || '');
        setMainId(nextMainId);

        const skillsCount = resp?.data?.skills?.length ?? 0;
        const expsCount = resp?.data?.experiences?.length ?? 0;
        toast(
          `🎉 CV importé ! ${skillsCount} compétences et ${expsCount} expériences extraites.`,
          'success'
        );
      } catch (err: any) {
        console.warn('[MonCvScreen] Erreur import backend, ajout local :', err);
        const newCvItem: Cv = {
          id: newId(),
          name: f.name,
          date: today(),
          size: `${Math.max(1, Math.round((f.size ?? 0) / 1024))} Ko`,
          lang: 'Français',
          format: ext === 'DOC' ? 'DOCX' : ext,
          kind: 'uploaded',
          localUri: f.uri,
        };
        saveList([newCvItem, ...list]);
        if (!mainId) {
          setMainId(newCvItem.id);
          store.set('mainCv', newCvItem.id);
        }
        toast('CV ajouté à votre dossier.', 'success');
      }
    } catch (e: any) {
      toast('Impossible de sélectionner le fichier.', 'error');
    }
  };

  const onMainAction = (a: 'view' | 'edit' | 'download' | 'more') => {
    if (!main) return;
    if (a === 'view') return openPreview(main);
    if (a === 'download') return download(main);
    if (a === 'more') return setSheet({ kind: 'menu', cv: main });
    setRenameVal(baseOf(main.name));
    setHeadline(main.headline || store.get('extractedHeadline', '') || '');
    return setSheet({ kind: 'edit' });
  };
  const onOption = (a: string) => {
    if (a === 'edit') {
      if (main) {
        setRenameVal(baseOf(main.name));
        setHeadline(main.headline || store.get('extractedHeadline', '') || '');
      }
      return setSheet({ kind: 'edit' });
    }
    if (a === 'create') return setSheet({ kind: 'templates' });
    if (a === 'main-help') return toast('Touchez le rond à droite d’un CV pour en faire votre CV principal.');
  };

  return (
    <AppPage
      aside={<ProfileAside />}
      width="narrow"
      header={
        <View style={{ paddingHorizontal: bar }}>
          <TopBar
            crumbs={[['Accueil', '/accueil'], ['Mon profil', '/profil'], ['Mon CV']]}
            backTo="/profil"
            right={
              <IconButton soft className="h-9 w-9" accessibilityLabel="Options" onPress={() => onMainAction('more')}>
                <Icon name="ellipsis-vertical" size={20} />
              </IconButton>
            }
          />
        </View>
      }
      bottom={
        <Button
          className={ctaButton(md)}
          onPress={() => router.push('/profil/formation' as Href)}
        >
          Étape suivante : Formations →
        </Button>
      }
    >
      <Text accessibilityRole="header" className={`${typo.page} text-[27px]`}>
        Mon CV
      </Text>
      <Text className="mt-1 text-[13.5px] text-muted">Gérez vos CV et dégainez le bon à chaque candidature.</Text>

      <View className="mt-4">
        {main ? (
          <View className="rounded-[18px] border border-line bg-white p-3.5">
            <View className="flex-row gap-3.5">
              <MainCvThumb cv={main} />
              <View className="min-w-0 flex-1">
                <View className="mb-px h-6 flex-row items-center gap-1 self-start rounded-md bg-brand-soft px-2">
                  <Icon name="sparkles" size={14} strokeWidth={2} />
                  <Text className="text-[11px] font-semibold">CV principal</Text>
                </View>
                <Text numberOfLines={1} className="mt-2 font-display text-[16px] font-bold">
                  {main.name}
                </Text>
                <Text className="text-[12px] text-muted">
                  Mis à jour le {main.date} • {main.size}
                </Text>
                <View className="mt-1.5 flex-row gap-1.5">
                  <Chip className="h-[24px] px-2.5" textClassName="text-[11px]">
                    {main.lang}
                  </Chip>
                  <Chip className="h-[24px] px-2.5" textClassName="text-[11px]">
                    {`Format ${main.format}`}
                  </Chip>
                </View>
              </View>
            </View>
            <View className="mt-3 flex-row gap-1.5">
              {ACTIONS.map(([ic, l, a], i) => (
                <Pressable
                  key={a}
                  accessibilityRole="button"
                  onPress={() => onMainAction(a)}
                  className="h-10 min-w-0 flex-row items-center justify-center gap-1.5 rounded-[12px] border border-line"
                  style={{ flexGrow: [1, 1.2, 1.35][i], flexBasis: 0 }}
                >
                  <Icon name={ic} size={16} strokeWidth={2} />
                  <Text numberOfLines={1} className="text-[12.5px] font-medium">
                    {l}
                  </Text>
                </Pressable>
              ))}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Plus d’actions"
                onPress={() => onMainAction('more')}
                className="h-10 w-10 items-center justify-center rounded-[12px] border border-line"
              >
                <Icon name="ellipsis" size={16} strokeWidth={2} />
              </Pressable>
            </View>
          </View>
        ) : (
          <View className="items-center rounded-[18px] border border-dashed border-line bg-white p-5">
            <View className="h-12 w-12 items-center justify-center rounded-full bg-field">
              <Icon name="file-up" size={24} strokeWidth={1.8} color={colors.muted} />
            </View>
            <Text className="mt-2.5 text-center font-display text-[15px] font-bold">Aucun CV principal</Text>
            <Text className="mt-0.5 text-center text-[12px] text-muted">
              Importez votre CV pour postuler en 1 clic et activer l’adaptation par l’IA.
            </Text>
            <Button
              variant="pill"
              className="mt-3.5 h-9 px-4"
              textClassName="text-[12.5px]"
              left={<Icon name="upload" size={15} strokeWidth={2.4} />}
              onPress={upload}
            >
              Importer mon premier CV
            </Button>
          </View>
        )}
      </View>

      <View className="mt-3 flex-row items-center gap-3 rounded-[18px] bg-brand-softer p-3.5">
        <View className="h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-soft">
          <Icon name="sparkles" size={20} strokeWidth={2} />
        </View>
        <View className="min-w-0 flex-1">
          <Text className="text-[13.5px] font-bold">Adapter mon CV avec l’IA</Text>
          <Text className="text-[11.5px] leading-snug text-muted">
            Une version optimisée de votre CV pour une offre précise.
          </Text>
        </View>
        <Button
          variant="pill"
          className="h-9 shrink-0 px-3"
          textClassName="text-[12px]"
          right={<Icon name="arrow-right" size={14} strokeWidth={2.4} />}
          onPress={() => setSheet({ kind: 'target' })}
        >
          Créer un CV ciblé
        </Button>
      </View>

      <View className="mt-5 flex-row items-center justify-between">
        <Text accessibilityRole="header" className="font-display text-[18px] font-bold">
          Mes CV
        </Text>
        <Button
          variant="pill"
          className="h-9 px-3.5"
          textClassName="text-[12.5px]"
          left={<Icon name="circle-plus" size={16} strokeWidth={2.2} />}
          onPress={upload}
        >
          Ajouter un CV
        </Button>
      </View>
      <View className="mt-3 gap-2.5">
        {list.length === 0 ? (
          <View className="items-center rounded-[16px] border border-dashed border-line bg-surface/50 p-6 text-center">
            <Icon name="file-text" size={32} strokeWidth={1.5} color={colors.muted} />
            <Text className="mt-2 text-[14px] font-semibold">Aucun CV dans votre dossier</Text>
            <Text className="mt-1 max-w-[260px] text-center text-[12px] text-muted">
              Vos CV importés ou générés par l’IA apparaîtront ici.
            </Text>
          </View>
        ) : (
          list.map((c) => (
            <View key={c.id} className="flex-row items-center gap-3 rounded-[16px] border border-line bg-white p-3">
              <FileIcon format={c.format} />
              <View className="min-w-0 flex-1">
                <Text numberOfLines={1} className="text-[13.5px] font-bold">
                  {c.name}
                </Text>
                <Text className="text-[11.5px] text-muted">
                  Mis à jour le {c.date} • {c.size}
                </Text>
                <View className="mt-1 flex-row flex-wrap gap-1.5">
                  <Chip className="h-[22px] px-2" textClassName="text-[10.5px]">
                    {c.lang}
                  </Chip>
                  <Chip className="h-[22px] px-2" textClassName="text-[10.5px]">
                    {`Format ${c.format}`}
                  </Chip>
                  {c.target ? (
                    <Chip className="h-[22px] bg-brand-softer px-2" textClassName="text-[10.5px]">
                      Ciblé
                    </Chip>
                  ) : null}
                </View>
              </View>
              {c.id === mainId ? (
                <View className="h-7 flex-row items-center gap-1 rounded-full bg-brand-soft px-2.5">
                  <Icon name="sparkles" size={14} strokeWidth={2} />
                  <Text className="text-[11px] font-semibold">principal</Text>
                </View>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Définir ${c.name} comme CV principal`}
                  onPress={() => makeMain(c.id)}
                >
                  <CheckDot on={false} />
                </Pressable>
              )}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Actions pour ${c.name}`}
                onPress={() => setSheet({ kind: 'menu', cv: c })}
                className="h-8 w-6 items-center justify-center"
              >
                <Icon name="ellipsis-vertical" size={20} strokeWidth={2} />
              </Pressable>
            </View>
          ))
        )}
      </View>

      <Text accessibilityRole="header" className="mt-5 font-display text-[18px] font-bold">
        Options complémentaires
      </Text>
      <OptionList items={OPTIONS} onPress={onOption} />

      {/* ------------------------------------------------------------------ sheets */}
      {sheet?.kind === 'menu' && (
        <Sheet title={sheet.cv.name} maxWidth={420} onClose={() => setSheet(null)}>
          <View className="mt-2">
            <MenuRow ic="eye" label="Aperçu" onPress={() => openPreview(sheet.cv)} />
            <MenuRow ic="pencil-line" label="Renommer" onPress={() => openRename(sheet.cv)} />
            <MenuRow ic="copy" label="Dupliquer" onPress={() => duplicate(sheet.cv)} />
            <MenuRow ic="share-2" label="Partager un lien" onPress={() => share(sheet.cv)} />
            <MenuRow ic="download" label="Télécharger" onPress={() => download(sheet.cv)} />
            {mainId === sheet.cv.id ? null : (
              <MenuRow ic="sparkles" label="Définir comme CV principal" onPress={() => (makeMain(sheet.cv.id), setSheet(null))} />
            )}
            <MenuRow ic="trash-2" label="Supprimer" danger onPress={() => remove(sheet.cv)} />
          </View>
        </Sheet>
      )}

      {sheet?.kind === 'rename' && (
        <Sheet title="Renommer le CV" maxWidth={480} onClose={() => setSheet(null)}>
          <View className="mt-3">
            <OutlineField
              label="Nom du fichier"
              value={renameVal}
              onChangeText={setRenameVal}
              autoFocus
              error={renameErr}
            />
            <Text className="mt-1 text-[11.5px] text-muted">Extension conservée : {extOf(sheet.cv.name)}</Text>
          </View>
          <Button className="mt-4" onPress={() => submitRename(sheet.cv)}>
            Renommer
          </Button>
        </Sheet>
      )}

      {sheet?.kind === 'preview' && (
        <Sheet title={`Aperçu — ${sheet.cv.name}`} maxWidth={980} onClose={() => setSheet(null)}>
          {sheet.cv.kind === 'uploaded' || !sheet.cv.template ? (
            <View className="mt-2">
              <View className="flex-row items-center justify-between">
                <Text className="text-[12.5px] text-muted">
                  Document original importé · {sheet.cv.format} ({sheet.cv.size})
                </Text>
                {previewUrl ? (
                  <Pressable
                    accessibilityRole="button"
                    onPress={() => {
                      if (Platform.OS === 'web' && typeof window !== 'undefined') {
                        window.open(previewUrl, '_blank');
                      } else {
                        Linking.openURL(previewUrl);
                      }
                    }}
                    className="flex-row items-center gap-1.5 rounded-full bg-brand-soft px-3 py-1"
                  >
                    <Icon name="external-link" size={13} strokeWidth={2.4} color={colors.brand.strong} />
                    <Text className="text-[12px] font-bold text-ink">Ouvrir en plein écran</Text>
                  </Pressable>
                ) : null}
              </View>

              {previewUrl && Platform.OS === 'web' && sheet.cv.format === 'PDF' ? (
                <View className="mt-3 h-[82vh] overflow-hidden rounded-[14px] border border-line bg-[#525659]">
                  {/* Visualiseur PDF natif du navigateur */}
                  <iframe
                    src={`${previewUrl}#toolbar=1&navpanes=0`}
                    title={sheet.cv.name}
                    style={{ width: '100%', height: '100%', border: 'none' }}
                  />
                </View>
              ) : previewUrl && Platform.OS === 'web' ? (
                <View className="mt-3 items-center justify-center rounded-[14px] border border-line bg-surface/50 p-8">
                  <FileIcon format={sheet.cv.format} />
                  <Text className="mt-3 text-center text-[15px] font-bold">{sheet.cv.name}</Text>
                  <Text className="mt-1 max-w-[360px] text-center text-[12px] text-muted">
                    Format {sheet.cv.format} ({sheet.cv.size}) — Document authentique conservé sur votre espace.
                  </Text>
                  <Button
                    variant="pill"
                    className="mt-4 h-9 px-4"
                    textClassName="text-[12.5px]"
                    left={<Icon name="external-link" size={15} strokeWidth={2.2} />}
                    onPress={() => {
                      if (typeof window !== 'undefined') window.open(previewUrl, '_blank');
                    }}
                  >
                    Ouvrir le fichier
                  </Button>
                </View>
              ) : (
                <View className="mt-3 items-center justify-center rounded-[14px] border border-line bg-surface/50 p-8">
                  <FileIcon format={sheet.cv.format} />
                  <Text className="mt-3 text-center text-[15px] font-bold">{sheet.cv.name}</Text>
                  <Text className="mt-1 text-center text-[12px] text-muted">
                    Fichier original {sheet.cv.format} ({sheet.cv.size})
                  </Text>
                  <Button
                    variant="pill"
                    className="mt-4 h-9 px-4"
                    textClassName="text-[12.5px]"
                    left={<Icon name="download" size={15} strokeWidth={2.2} />}
                    onPress={() => download(sheet.cv)}
                  >
                    Télécharger le document
                  </Button>
                </View>
              )}

              <View className="mt-4 flex-row gap-2">
                {previewUrl ? (
                  <View className="flex-1">
                    <Button
                      variant="outline"
                      left={<Icon name="external-link" size={16} strokeWidth={2.2} />}
                      onPress={() => {
                        if (Platform.OS === 'web' && typeof window !== 'undefined') {
                          window.open(previewUrl, '_blank');
                        } else {
                          Linking.openURL(previewUrl);
                        }
                      }}
                    >
                      Ouvrir dans un nouvel onglet
                    </Button>
                  </View>
                ) : null}
                <View className="flex-1">
                  <Button left={<Icon name="download" size={16} strokeWidth={2.2} />} onPress={() => download(sheet.cv)}>
                    Télécharger
                  </Button>
                </View>
              </View>
            </View>
          ) : (
            <>
              <Text className="mt-1 text-[12.5px] text-muted">
                CV généré depuis votre profil Kenno.
              </Text>
              <CvPreview cv={sheet.cv} />
              <Button className="mt-4" left={<Icon name="download" size={16} strokeWidth={2.2} />} onPress={() => download(sheet.cv)}>
                Télécharger
              </Button>
            </>
          )}
        </Sheet>
      )}

      {sheet?.kind === 'templates' && (
        <Sheet title="Créer un CV depuis un modèle" maxWidth={640} onClose={() => setSheet(null)}>
          <Text className="mt-1 text-[12.5px] text-muted">
            Le CV est rempli avec votre profil : informations, expériences, formation, compétences.
          </Text>
          <View className="mt-3 flex-row flex-wrap gap-3">
            {TEMPLATES.map((t) => (
              <View key={t.id} className="flex-1 basis-[45%] rounded-[14px] border border-line p-2.5">
                <View className="h-[90px] rounded-[10px] border border-line p-2" style={{ backgroundColor: `${t.accent}14` }}>
                  <View className="h-2.5 w-[70%] rounded-full" style={{ backgroundColor: t.accent }} />
                  <View className="mt-1.5 h-1.5 w-[45%] rounded-full bg-[#E3E6EA]" />
                  <View className="mt-2 h-1.5 w-[90%] rounded-full bg-[#E3E6EA]" />
                  <View className="mt-1 h-1.5 w-[80%] rounded-full bg-[#E3E6EA]" />
                </View>
                <Text className="mt-2 text-[13.5px] font-bold">{t.name}</Text>
                <Text className="text-[11.5px] leading-snug text-muted">{t.text}</Text>
                <Button variant="pill" className="mt-2 h-9 w-full" textClassName="text-[12px]" onPress={() => applyTemplate(t)}>
                  Utiliser ce modèle
                </Button>
              </View>
            ))}
          </View>
        </Sheet>
      )}

      {sheet?.kind === 'target' && (
        <Sheet title="CV ciblé : choisir une offre" maxWidth={640} onClose={() => setSheet(null)}>
          <Text className="mt-1 text-[12.5px] text-muted">
            Kenno met en avant vos compétences qui correspondent à l’offre. Rien n’est inventé : vous relisez avant
            d’enregistrer.
          </Text>
          <ScrollView className="mt-3 max-h-[60vh]" contentContainerClassName="gap-2">
            {realJobs.length === 0 ? (
              <Text className="py-6 text-center text-[13px] text-muted">Aucune offre à cibler pour l’instant. Explorez les offres, puis revenez ici.</Text>
            ) : (
              [...realJobs]
                .sort((a, b) => (b.match ?? -1) - (a.match ?? -1))
                .slice(0, 15)
                .map((j) => {
                  const comp = safeCompany(j);
                  return (
                    <Pressable
                      key={j.id}
                      accessibilityRole="button"
                      onPress={() => {
                        setHeadline(jobTitle(j));
                        setFileName(`CV_${slug(comp.name)}_${slug(j.contract || 'Offre')}.pdf`);
                        setSheet({ kind: 'proposal', jobId: j.id });
                      }}
                      className="flex-row items-center gap-3 rounded-[14px] border border-line p-2.5"
                    >
                      <CompanyLogo company={comp} size={40} />
                      <View className="min-w-0 flex-1">
                        <Text numberOfLines={1} className="text-[13.5px] font-semibold">
                          {jobTitle(j)}
                        </Text>
                        <Text numberOfLines={1} className="text-[11.5px] text-muted">
                          {comp.name} • {j.city}
                        </Text>
                      </View>
                      {typeof j.match === 'number' ? (
                        <View className="rounded-full bg-brand-soft px-2 py-0.5">
                          <Text className="text-[11px] font-semibold">{j.match} %</Text>
                        </View>
                      ) : null}
                    </Pressable>
                  );
                })
            )}
          </ScrollView>
        </Sheet>
      )}

      {sheet?.kind === 'proposal' &&
        (() => {
          const j = realJobs.find((x) => x.id === sheet.jobId) || getCachedJob(sheet.jobId) || realJobs[0];
          if (!j) return null;
          const tech = skillsOf('tech').map(([n]) => n);
          const lc = tech.map((k) => k.toLowerCase());
          const jobSkills = Array.isArray(j?.skills) ? j.skills : [];
          const jobMissing = Array.isArray(j?.missing) ? j.missing : [];
          const has = jobSkills.filter((k) => lc.includes(k.toLowerCase()));
          const gaps = [...jobSkills, ...jobMissing].filter((k) => !lc.includes(k.toLowerCase()));
          const off = store.get<string[]>('expHidden', []);
          const exps = experiences()
            .filter((e) => !off.includes(e.id))
            .map((e) => ({ e, n: (e.skills || []).filter((k) => jobSkills.some((x) => x.toLowerCase() === k.toLowerCase())).length }))
            .sort((a, b) => b.n - a.n);
          const tag = (k: string, brand?: boolean) => (
            <View key={k} className={cn('rounded-full px-2.5 py-0.5', brand ? 'bg-brand-softer' : 'bg-field')}>
              <Text className="text-[12px]">{k}</Text>
            </View>
          );
          return (
            <Sheet title="Proposition de CV ciblé" maxWidth={640} onClose={() => setSheet(null)}>
              <Text className="mt-2 text-[12px] font-semibold uppercase tracking-wide text-muted">Pour l’offre</Text>
              <Text className="text-[14px] font-semibold">{j?.title}</Text>
              <View className="mt-3 gap-3">
                <OutlineField label="Titre du CV" value={headline} onChangeText={setHeadline} />
                <View>
                  <Text className="text-[12px] font-semibold">Compétences mises en avant ({has.length})</Text>
                  <View className="mt-1.5 flex-row flex-wrap gap-1.5">
                    {has.length ? (
                      has.map((k) => tag(k, true))
                    ) : (
                      <Text className="text-[12.5px] text-muted">Aucune compétence de l’offre dans votre profil.</Text>
                    )}
                  </View>
                </View>
                <View>
                  <Text className="text-[12px] font-semibold">Demandées, absentes de votre profil</Text>
                  <Text className="text-[11.5px] text-muted">Ajoutez-les dans Compétences seulement si vous les maîtrisez.</Text>
                  <View className="mt-1.5 flex-row flex-wrap gap-1.5">
                    {gaps.length ? gaps.map((k) => tag(k)) : <Text className="text-[12.5px] text-muted">Aucune : bel alignement.</Text>}
                  </View>
                </View>
                <View>
                  <Text className="text-[12px] font-semibold">Ordre des expériences</Text>
                  {exps.map(({ e, n }, i) => (
                    <Text key={e.id} className="text-[13px]">
                      {i + 1}. {e.title} — {e.company}{' '}
                      <Text className="text-muted">
                        ({n} compétence{n > 1 ? 's' : ''} de l’offre)
                      </Text>
                    </Text>
                  ))}
                </View>
                <OutlineField label="Nom du fichier" value={fileName} onChangeText={setFileName} />
              </View>
              <View className="mt-4 flex-row gap-2">
                <View className="flex-1">
                  <Button variant="outline" onPress={() => setSheet({ kind: 'target' })}>
                    Changer d’offre
                  </Button>
                </View>
                <View className="flex-1">
                  <Button onPress={() => saveTarget(j.id)}>Créer ce CV</Button>
                </View>
              </View>
            </Sheet>
          );
        })()}

      {sheet?.kind === 'edit' && (
        <Sheet title="Modifier mon CV" maxWidth={520} onClose={() => setSheet(null)}>
          {main ? (
            <View className="mt-2 gap-3">
              <Text className="text-[12.5px] text-muted">
                {main.kind === 'uploaded' || !main.template
                  ? `Votre CV principal (${main.name}) est un fichier importé. Vous pouvez modifier son nom et son titre affiché, remplacer le fichier, ou éditer les rubriques de votre profil.`
                  : 'Modifiez le titre de votre CV ou mettez à jour une rubrique de votre profil.'}
              </Text>
              <OutlineField
                label="Nom du CV"
                value={renameVal}
                onChangeText={setRenameVal}
                placeholder="Ex : CV_Developpeur_Fullstack"
              />
              <OutlineField
                label="Titre professionnel affiché"
                value={headline}
                onChangeText={setHeadline}
                placeholder="Ex : Développeur Fullstack React / Python"
              />
              <View className="flex-row gap-2">
                <View className="flex-1">
                  <Button
                    onPress={async () => {
                      const cleanName = (renameVal.trim() || baseOf(main.name)).replace(/[\\/:*?"<>|]/g, '');
                      const full = cleanName + extOf(main.name);
                      saveList(
                        list.map((x) =>
                          x.id === main.id ? { ...x, name: full, headline: headline.trim() || x.headline } : x
                        )
                      );
                      if (headline.trim()) store.set('extractedHeadline', headline.trim());
                      setSheet(null);
                      toast('Modifications du CV enregistrées.', 'success');
                      try {
                        await profileApi.updateCV(main.id, {
                          title: cleanName,
                          headline: headline.trim(),
                        });
                        if (headline.trim()) {
                          await profileApi.updateProfile({ headline: headline.trim() });
                        }
                      } catch {
                        // ignore offline
                      }
                    }}
                  >
                    Enregistrer
                  </Button>
                </View>
                <View className="flex-1">
                  <Button
                    variant="outline"
                    left={<Icon name="upload" size={16} strokeWidth={2.2} />}
                    onPress={() => {
                      setSheet(null);
                      upload();
                    }}
                  >
                    Remplacer le fichier
                  </Button>
                </View>
              </View>
            </View>
          ) : (
            <View className="mt-2">
              <Button
                left={<Icon name="upload" size={16} strokeWidth={2.2} />}
                onPress={() => {
                  setSheet(null);
                  upload();
                }}
              >
                Importer un fichier CV
              </Button>
            </View>
          )}
          <Text className="mt-4 text-[12px] font-semibold text-muted">
            Mettre à jour les rubriques de mon profil :
          </Text>
          <View className="mt-2 rounded-[14px] border border-line">
            {(
              [
                ['user-round', 'Informations personnelles', '/profil/informations'],
                ['briefcase-business', 'Expériences', '/profil/experiences'],
                ['graduation-cap', 'Formation', '/profil/formation'],
                ['sparkles', 'Compétences', '/profil/competences'],
              ] as [IconName, string, string][]
            ).map(([ic, l, to], i) => (
              <Pressable
                key={to}
                accessibilityRole="button"
                onPress={() => {
                  setSheet(null);
                  router.push(to as Href);
                }}
                className={cn('h-12 flex-row items-center gap-3 px-3', i > 0 && 'border-t border-line')}
              >
                <Icon name={ic} size={20} strokeWidth={2} />
                <Text className="flex-1 text-[14px]">{l}</Text>
                <Icon name="chevron-right" size={20} strokeWidth={2} />
              </Pressable>
            ))}
          </View>
        </Sheet>
      )}
    </AppPage>
  );
}
