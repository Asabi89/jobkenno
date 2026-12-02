/**
 * Application flow (prototype frontend/js/components/apply.js): 3 steps (dossier → questions → récapitulatif),
 * draft kept per offer in the store, applications recorded locally (demo, no server).
 */
import * as DocumentPicker from 'expo-document-picker';
import { router, type Href } from 'expo-router';
import { Pressable, View, useWindowDimensions } from 'react-native';

import type { Company, Job } from '@/shared/types';
import { candidaturesApi } from '@/features/candidatures/api';
import { centred, useAppColumns } from '@/shared/layout';
import { isSignedIn } from '@/shared/session';
import { store } from '@/shared/storage';
import { colors, shadows } from '@/shared/theme/tokens';
import { Breadcrumb, Button, CompanyLogo, Icon, IconButton, Text, TopBar, cn, confirm, useBreakpoint, type IconName } from '@/shared/ui';

import { cacheRealJob, getCachedJob } from '@/features/offres/cache';

export { cacheRealJob, getCachedJob };

export function safeJob(id: string): Job {
  return (
    getCachedJob(id) || {
      id,
      company: 'Entreprise partenaire',
      title: 'Offre d’emploi',
      short: 'Offre d’emploi',
      city: 'France',
      mode: 'Présentiel',
      contract: 'CDI',
      schedule: 'Temps plein',
      salary: null,
      match: 85,
      apply: 'internal',
      published: 'Récent',
      skills: [],
      missing: [],
      nice: [],
    }
  );
}

export function safeCompany(j?: Job): Company {
  if (!j) {
    return {
      id: 'entreprise',
      name: 'Entreprise partenaire',
      logo: undefined as any,
      sector: 'Entreprise vérifiée',
      size: 'France',
      rating: null,
    };
  }
  const anyJob = j as any;
  return {
    id: (j.company || 'entreprise').toLowerCase().replace(/[^a-z0-9]/g, '-'),
    name: j.company || 'Entreprise partenaire',
    logo: anyJob.companyLogo,
    sector: anyJob.companySector || 'Entreprise vérifiée',
    size: anyJob.companySize || j.city || 'France',
    rating: anyJob.companyRating ?? null,
    website: anyJob.companyWebsite,
    about: anyJob.companyAbout,
  } as Company;
}

export const APPLY_STEPS = [
  { path: '', label: 'Votre dossier' },
  { path: '/questions', label: 'Questions du recruteur' },
  { path: '/finaliser', label: 'Récapitulatif' },
];

export const QUESTIONS = [{ id: 'dispo', text: 'Êtes-vous disponible pour un entretien dans les 2 prochaines semaines ?', options: ['Oui', 'Non', 'À déterminer'] }];

export function questionsForJob(jobId: string): Array<{ id: string; text: string; options: string[] }> {
  const j = safeJob(jobId) as any;
  if (Array.isArray(j?.questions) && j.questions.length > 0) {
    return j.questions;
  }
  return QUESTIONS;
}

export const OTHER_CVS: FileInfo[] = [];

export type FileInfo = { name: string; size?: string };
export type Draft = { letter: string; extraFiles: FileInfo[]; visible: boolean; cv: FileInfo; answers: Record<string, string> };
export type Application = {
  id: string;
  job: string;
  status: string;
  sent: string;
  kind?: 'internal' | 'external';
  applyUrl?: string;
};

export function normalizeAppStatus(rawStatus?: string, kind?: string): string {
  if (!rawStatus) return kind === 'external' ? 'external_pending' : 'sent';
  if (rawStatus === 'to_finalize' || rawStatus === 'external_pending') return 'external_pending';
  if (rawStatus === 'viewed' || rawStatus === 'in_review' || rawStatus === 'in_progress') return 'in_progress';
  if (rawStatus === 'interview' || rawStatus === 'offer' || rawStatus === 'hired') return 'interview';
  if (rawStatus === 'rejected') return 'rejected';
  if (rawStatus === 'withdrawn') return 'withdrawn';
  return 'sent';
}

export function formatAppDate(item: any): string {
  if (!item) {
    return new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  const raw =
    typeof item === 'string'
      ? item
      : item?.submitted_at || item?.sent_at || item?.created_at || item?.updated_at || item?.sent || item?.date;
  if (!raw || raw === 'Invalid Date' || String(raw).toLowerCase().includes('invalid')) {
    return new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
  }
  const str = String(raw).trim();
  if (/^\d{1,2}\s+[a-zà-ÿ.]+\s+\d{4}$/i.test(str)) {
    return str;
  }
  const d = new Date(str);
  if (Number.isNaN(d.getTime())) {
    return str;
  }
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
}

export const go = (href: string, replace = false) => (replace ? router.replace(href as Href) : router.push(href as Href));

/** Draft of an in-progress application, per job (letter, files, answers, visibility). */
export function draft(jobId: string): Draft {
  const imported = store.get<FileInfo | null>('cvImported', null);
  const validImported =
    imported && imported.name && imported.name !== 'Mon_CV.pdf' && imported.name !== 'CV_David_Ahouangbo.pdf'
      ? imported
      : null;
  const mainCvStored = store.get<string>('mainCv', '');
  const cvListStored = (store.get<Array<{ id: string; name: string; size?: string }>>('cvList', []) || []).filter(
    (c) =>
      c.name &&
      c.name !== 'CV_David_Ahouangbo.pdf' &&
      c.name !== 'CV_Alternance_IT.docx' &&
      c.name !== 'CV_International.pdf' &&
      c.name !== 'Mon_CV.pdf'
  );
  const mainFromList = cvListStored.find((c) => c.id === mainCvStored) || cvListStored[0];
  const initialCv = validImported || (mainFromList?.name ? { name: mainFromList.name, size: mainFromList.size } : { name: '', size: '' });

  return store.get<Draft>(`draft:${jobId}`, {
    letter: '',
    extraFiles: [],
    visible: true,
    cv: initialCv,
    answers: {},
  });
}

export function saveDraft(jobId: string, patch: Partial<Draft>) {
  return store.set(`draft:${jobId}`, { ...draft(jobId), ...patch });
}

/** All applications: only the candidate's real applications from store/backend (newest first). */
export function allApplications(): Application[] {
  const mine = store.get<Application[]>('myApplications', []);
  const off = store.get<string[]>('withdrawn', []);
  return mine.filter((a) => !off.includes(a.job));
}

/** Retirer sa candidature : la retirer de la liste locale et appeler le backend si connecté. */
export async function withdrawApplication(jobId: string, appId?: string) {
  store.set(
    'myApplications',
    store.get<Application[]>('myApplications', []).filter((a) => a.job !== jobId),
  );
  const off = store.get<string[]>('withdrawn', []);
  if (!off.includes(jobId)) store.set('withdrawn', [...off, jobId]);

  if (isSignedIn()) {
    try {
      await candidaturesApi.withdraw(appId || jobId);
    } catch {
      // offline/handled
    }
  }
}

export const hasApplied = (jobId: string) => allApplications().some((a) => a.job === jobId && a.status !== 'external_pending');

const SHORT_MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

export async function recordApplication(jobId: string, status: string) {
  // toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }) → « 21 oct. 2026 »
  const d = new Date();
  const today = `${d.getDate()} ${SHORT_MONTHS[d.getMonth()]} ${d.getFullYear()}`;
  const mine = store.get<Application[]>('myApplications', []).filter((a) => a.job !== jobId);
  store.set('myApplications', [{ id: `app-${jobId}-${Date.now()}`, job: jobId, status, sent: today }, ...mine]);
  const dState = draft(jobId);
  store.set(`draft:${jobId}`, undefined);

  if (isSignedIn()) {
    try {
      if (status === 'external_pending') {
        const ext = await candidaturesApi.startExternal(jobId);
        if (ext?.id) {
          store.set(
            'myApplications',
            store.get<Application[]>('myApplications', []).map((a) => (a.job === jobId ? { ...a, id: ext.id } : a))
          );
        }
      } else {
        const res = await candidaturesApi.apply(jobId, {
          letter: dState.letter,
          answers: dState.answers,
          visible: dState.visible,
        });
        if (res?.application?.id) {
          store.set(
            'myApplications',
            store.get<Application[]>('myApplications', []).map((a) => (a.job === jobId ? { ...a, id: res.application.id } : a))
          );
        }
      }
    } catch {
      // offline/stored locally
    }
  }
}

/** Local template — not AI: fills a short letter from the profile and the offer. */
export function letterFromProfile(jobId: string) {
  const j = safeJob(jobId);
  const u = store.get<Record<string, any>>('user', {});
  const p = store.get<Record<string, any>>('profile', {});
  const firstName = u.firstName || u.first_name || p.firstName || '';
  const lastName = u.lastName || u.last_name || p.lastName || '';
  const candidateName = `${firstName} ${lastName}`.trim() || 'Candidat';
  const skills = j.skills.slice(0, 3).join(', ');
  return `Bonjour,\n\nJe vous adresse ma candidature pour le poste de ${j.short || j.title}. Mes compétences en ${skills} correspondent à vos besoins, et je suis prêt(e) à m’investir pleinement dans votre équipe.\n\nJe serais ravi(e) d’échanger avec vous.\n\nCordialement,\n${candidateName}`;
}

/** « × » of the flow: the app's confirmation modal (mockup ecrana/Ecrana/modal.png), then back to the offer. */
export async function confirmQuit(id: string) {
  const ok = await confirm({
    title: 'Quitter la candidature ?',
    message: 'Votre brouillon est conservé.',
    detail: 'Vous pourrez reprendre votre candidature plus tard.',
    cancelLabel: 'Continuer',
    confirmLabel: 'Quitter',
  });
  if (ok) go(`/offre/${id}`);
}

/**
 * Header shared by the 3 steps (from mockup #15): « Postuler » bar with « × », company, job title,
 * 3-segment progress bar with the step counter and label. Desktop (≥ 1024 px): ApplyHeaderDesktop.
 */
export function ApplyHeader({ id, step }: { id: string; step: number }) {
  const { bar, head } = useAppColumns('app');
  const { lg } = useBreakpoint();
  const j = safeJob(id);
  const c = safeCompany(j);
  const prev = step === 1 ? `/offre/${id}` : `/postuler/${id}${APPLY_STEPS[step - 2].path}`;
  if (lg) return <ApplyHeaderDesktop id={id} step={step} />;
  return (
    <>
      <View style={{ paddingHorizontal: bar }}>
        <TopBar
          title="Postuler"
          backTo={prev}
          right={
            <IconButton className="h-9 w-9" accessibilityLabel="Quitter la candidature" onPress={() => confirmQuit(id)}>
              <Icon name="x" size={20} strokeWidth={2.2} />
            </IconButton>
          }
        />
      </View>
      <View className="shrink-0 pb-3" style={{ paddingHorizontal: head }}>
        <View className="flex-row items-center gap-3">
          <CompanyLogo company={c} size={48} rounded="rounded-[12px]" />
          <View className="min-w-0 flex-1">
            <Text className="font-display text-[15px] font-bold">{c.name}</Text>
            <Text numberOfLines={1} className="text-[12px] text-muted">
              {c.sector} · {j.city} · {j.mode}
            </Text>
          </View>
        </View>
        <Text accessibilityRole="header" className="mt-2.5 font-display text-[19px] font-bold leading-tight">
          {j.short || j.title}
        </Text>
        <View accessibilityRole="progressbar" accessibilityValue={{ min: 1, max: 3, now: step }} className="mt-3 flex-row items-center gap-1.5">
          {[1, 2, 3].map((n) => (
            <View key={n} className={cn('h-[5px] flex-1 rounded-full', n <= step ? 'bg-brand' : 'bg-line')} />
          ))}
          <Text className="ml-1 text-[12px] font-semibold text-muted">{step}/3</Text>
        </View>
        <Text className="mt-1.5 text-[12.5px] font-semibold">
          Étape {step} · {APPLY_STEPS[step - 1].label}
        </Text>
      </View>
    </>
  );
}

/**
 * Desktop header of the apply steps (prototype apply.js, ≥ 1024 px): breadcrumb instead of the « Postuler » bar,
 * company with « Quitter », larger title, labelled steps — on the 1280 px page of AppPage's `aside` layout.
 */
function ApplyHeaderDesktop({ id, step }: { id: string; step: number }) {
  const { width } = useWindowDimensions();
  const j = safeJob(id);
  const c = safeCompany(j);
  return (
    <View style={{ paddingHorizontal: centred(width, 1280, 32) }}>
      <Breadcrumb crumbs={[['Accueil', '/accueil'], ['Offres', '/rechercher'], [j.short || j.title, `/offre/${id}`], ['Postuler']]} />
      <View className="pb-6">
        <View className="flex-row items-center gap-3">
          <CompanyLogo company={c} size={48} rounded="rounded-[12px]" />
          <View className="min-w-0 flex-1">
            <Text className="font-display text-[15px] font-bold">{c.name}</Text>
            <Text numberOfLines={1} className="text-[12px] text-muted">
              {c.sector} · {j.city} · {j.mode}
            </Text>
          </View>
          <Pressable accessibilityRole="button" onPress={() => confirmQuit(id)} className="h-10 flex-row items-center gap-2 rounded-full border border-line bg-white px-4">
            <Icon name="x" size={16} strokeWidth={2.4} />
            <Text className="text-[13.5px] font-semibold">Quitter</Text>
          </Pressable>
        </View>
        <Text accessibilityRole="header" className="mt-3 font-display text-[28px] font-bold leading-tight">
          {j.short || j.title}
        </Text>
        <View accessibilityLabel="Étapes de la candidature" className="mt-5 flex-row items-center gap-3">
          {APPLY_STEPS.map((s, i) => {
            const n = i + 1;
            const state = n < step ? 'done' : n === step ? 'on' : 'todo';
            return (
              <View key={s.label} className="min-w-0 flex-1 flex-row items-center gap-3">
                <View className={cn('h-9 w-9 items-center justify-center rounded-full', state === 'done' ? 'bg-success' : state === 'on' ? 'bg-brand' : 'bg-field')}>
                  {state === 'done' ? <Icon name="check" size={16} strokeWidth={3} color="#fff" /> : <Text className={cn('text-[14px] font-bold', state === 'todo' && 'text-muted')}>{n}</Text>}
                </View>
                <Text numberOfLines={1} className={cn('shrink text-[14px]', state === 'todo' ? 'text-muted' : 'font-semibold')}>
                  {s.label}
                </Text>
                {n < APPLY_STEPS.length && <View className="h-px min-w-6 flex-1 bg-line" />}
              </View>
            );
          })}
        </View>
      </View>
    </View>
  );
}

/** Desktop side column of the apply steps (prototype applyAside): the offer in short, and what the recruiter receives. */
export function ApplyAside({ id }: { id: string }) {
  const j = safeJob(id);
  const c = safeCompany(j);
  const facts: [IconName, string][] = [
    ['map-pin', j.city],
    ['briefcase-business', `${j.contract} · ${j.mode}`],
    ['banknote', j.salary || 'Salaire non indiqué'],
  ];
  return (
    <View accessibilityLabel="L’offre">
      <View className="rounded-[18px] border border-line bg-white p-5" style={{ boxShadow: shadows.card }}>
        <View className="flex-row items-center gap-3">
          <CompanyLogo company={c} size={52} rounded="rounded-[12px]" />
          <View className="min-w-0">
            <Text className="font-display text-[15px] font-bold">{c.name}</Text>
            <Text className="text-[12.5px] text-muted">{c.sector}</Text>
          </View>
        </View>
        <Text className="mt-3 font-display text-[17px] font-bold leading-snug">{j.short || j.title}</Text>
        <View className="mt-3 gap-1.5">
          {facts.map(([ic, label]) => (
            <View key={ic} className="flex-row items-center gap-2">
              <Icon name={ic} size={16} color={colors.muted} />
              <Text className="text-[13px] text-muted">{label}</Text>
            </View>
          ))}
        </View>
        <View className="mt-3 flex-row flex-wrap gap-1.5">
          {j.skills.slice(0, 6).map((sk) => (
            <View key={sk} className="rounded-full bg-field px-2.5 py-1">
              <Text className="text-[12px]">{sk}</Text>
            </View>
          ))}
        </View>
        <Pressable accessibilityRole="link" onPress={() => go(`/offre/${id}`)} className="mt-4 flex-row items-center gap-1.5 self-start">
          <Text className="text-[13.5px] font-semibold text-info">Revoir l’offre</Text>
          <Icon name="arrow-right" size={16} strokeWidth={2.2} color={colors.info.DEFAULT} />
        </Pressable>
      </View>
      <View className="mt-3 flex-row gap-3 rounded-[16px] bg-brand-softer p-4">
        <View className="mt-0.5">
          <Icon name="shield-check" size={20} />
        </View>
        <View className="min-w-0 flex-1">
          <Text className="text-[13.5px] font-semibold">Ce que reçoit {c.name}</Text>
          <Text className="text-[12.5px] leading-snug text-muted">Votre CV, votre lettre et vos réponses, pour cette offre uniquement. Votre brouillon reste sur cet appareil jusqu’à l’envoi.</Text>
        </View>
      </View>
    </View>
  );
}

export function FileBadge({ name }: { name: string }) {
  const ext = (name.split('.').pop() || '').toUpperCase();
  return (
    <View className="h-9 w-8 shrink-0 items-center justify-center rounded-[5px]" style={{ backgroundColor: ext === 'PDF' ? '#E5484D' : '#2F6FE4' }}>
      <Text className="text-[8px] font-black text-[#fff]">{ext}</Text>
    </View>
  );
}

/** CV picker of step 1: selected CV + « Choisir un autre CV » list (open when no CV is selected). */
export function CvPicker({ d, listOpen, onToggle, onPick }: { d: Draft; listOpen: boolean; onToggle: () => void; onPick: (f: FileInfo) => void }) {
  const storedCvList = (store.get<Array<{ name: string; size?: string }>>('cvList', []) || []).filter(
    (c) =>
      c.name &&
      c.name !== 'CV_David_Ahouangbo.pdf' &&
      c.name !== 'CV_Alternance_IT.docx' &&
      c.name !== 'CV_International.pdf' &&
      c.name !== 'Mon_CV.pdf'
  );
  const imported = store.get<FileInfo | null>('cvImported', null);
  const availableCvs: FileInfo[] = [];
  if (imported && imported.name && imported.name !== 'Mon_CV.pdf' && imported.name !== 'CV_David_Ahouangbo.pdf') {
    availableCvs.push(imported);
  }
  for (const c of storedCvList) {
    if (!availableCvs.some((x) => x.name === c.name)) {
      availableCvs.push({ name: c.name, size: c.size });
    }
  }

  const uploadNew = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
        copyToCacheDirectory: false,
      });
      if (!res.canceled && res.assets && res.assets[0]) {
        const a = res.assets[0];
        const bytes = a.size ?? 0;
        const size = bytes > 1024 * 1024 ? `${(bytes / 1048576).toFixed(1)} Mo` : `${Math.max(1, Math.round(bytes / 1024))} Ko`;
        const newFile: FileInfo = { name: a.name, size };
        store.set('cvImported', newFile);
        onPick(newFile);
      }
    } catch (err) {
      console.warn('[CvPicker] Error picking document:', err);
    }
  };

  const hasCv = Boolean(d.cv && d.cv.name && d.cv.name !== 'Mon_CV.pdf' && d.cv.name !== 'CV_David_Ahouangbo.pdf');

  return (
    <>
      {hasCv ? (
        <View className="flex-row items-center gap-3 rounded-[14px] border border-line bg-white px-3.5 py-3">
          <FileBadge name={d.cv.name} />
          <View className="min-w-0 flex-1">
            <Text numberOfLines={1} className="text-[14px] font-bold">
              {d.cv.name}
            </Text>
            <Text className="text-[11.5px] text-muted">{d.cv.size || '1 Mo'} · prêt à être envoyé</Text>
          </View>
          <View className="h-6 w-6 items-center justify-center rounded-full bg-success">
            <Icon name="check" size={14} strokeWidth={3} color="#fff" />
          </View>
        </View>
      ) : (
        <View className="rounded-[14px] border border-dashed border-[#F1C94A] bg-brand-softer p-3.5">
          <View className="flex-row items-center gap-3">
            <View className="h-10 w-10 items-center justify-center rounded-full bg-brand-soft">
              <Icon name="file-up" size={20} strokeWidth={2} />
            </View>
            <View className="min-w-0 flex-1">
              <Text className="text-[13px] font-bold">Aucun CV sélectionné</Text>
              <Text className="text-[11.5px] text-muted">Importez un CV pour continuer votre candidature.</Text>
            </View>
            <Button variant="pill" className="h-8 px-3" textClassName="text-[11.5px]" onPress={uploadNew}>
              Importer
            </Button>
          </View>
        </View>
      )}

      {availableCvs.length > 1 && (
        <Pressable accessibilityRole="button" onPress={onToggle} className="mt-2 h-10 w-full flex-row items-center justify-center gap-1.5 rounded-[12px] bg-field">
          <Icon name="repeat" size={16} strokeWidth={2.2} />
          <Text className="text-[13px] font-semibold">Choisir parmi mes autres CV ({availableCvs.length})</Text>
        </Pressable>
      )}

      {(listOpen || !hasCv) && availableCvs.length > 0 && (
        <View className="mt-2 gap-1.5">
          {availableCvs.map((c) => {
            const on = c.name === d.cv.name;
            return (
              <Pressable
                key={c.name}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() => onPick(c)}
                className={cn('w-full flex-row items-center justify-between rounded-[10px] border px-3 py-2', on ? 'border-brand bg-brand-softer' : 'border-line bg-white')}
              >
                <Text className={cn('text-[12.5px]', on && 'font-semibold')}>{c.name}</Text>
                <Text className={cn('text-[12.5px] text-muted', on && 'font-semibold')}>{c.size}</Text>
              </Pressable>
            );
          })}
        </View>
      )}

      {hasCv && (
        <Pressable accessibilityRole="button" onPress={uploadNew} className="mt-2 flex-row items-center justify-center gap-1.5 py-1">
          <Icon name="upload" size={14} color={colors.muted} />
          <Text className="text-[12px] text-muted">Importer un nouveau fichier</Text>
        </Pressable>
      )}
    </>
  );
}

/** Offre introuvable (the prototype renders a bare top bar and a centred line). */
export function NotFound() {
  return (
    <View className="flex-1 bg-canvas">
      <TopBar />
      <Text className="p-8 text-center text-muted">Offre introuvable.</Text>
    </View>
  );
}
