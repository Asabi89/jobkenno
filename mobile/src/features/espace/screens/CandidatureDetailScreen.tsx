/** Mockup #34 — Détail de la candidature : statut, frise, onglets, infos, documents, suivi (prototype p34-detail-candidature.js). */
import { router, type Href } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, TextInput, View } from 'react-native';

import {
  allApplications,
  cacheRealJob,
  formatAppDate,
  getCachedJob,
  normalizeAppStatus,
  safeCompany,
  safeJob,
  type Application,
  ApplyAside,
  withdrawApplication,
  draft,
} from '@/features/candidature/apply';
import { candidaturesApi } from '@/features/candidatures/api';
import { jobsApi, normalizeJob } from '@/features/offres/api';
import type { Company, Job } from '@/shared/types';
import { AppPage, ctaButton, useAppColumns } from '@/shared/layout';
import { isSignedIn } from '@/shared/session';
import { store } from '@/shared/storage';
import { backgroundSync } from '@/shared/sync';
import { colors } from '@/shared/theme/tokens';
import { Button, CompanyLogo, confirm, Grid, Icon, IconButton, Text, TopBar, cn, inputStyle, toast, typo, type IconName } from '@/shared/ui';

const STEPS: [string, string, IconName][] = [
  ['sent', 'Candidature\nenvoyée', 'check'],
  ['review', 'En cours\nd’étude', 'hourglass'],
  ['interview', 'Entretien', 'message-circle'],
  ['decision', 'Décision', 'star'],
];
const PROGRESS: Record<string, number> = { sent: 0, external_pending: 0, in_progress: 1, interview: 2, rejected: 3 };
const HEAD: Record<string, [IconName, string, string]> = {
  sent: ['send', 'Candidature envoyée', 'Votre candidature est arrivée. L’entreprise ne l’a pas encore ouverte.'],
  in_progress: ['hourglass', 'En cours d’étude', 'Votre candidature a bien été envoyée. L’entreprise consulte votre profil.'],
  interview: ['calendar', 'Entretien proposé', 'Bonne nouvelle : l’entreprise souhaite vous rencontrer !'],
  rejected: ['circle-x', 'Candidature non retenue', 'Pas cette fois. Ça arrive aux meilleurs, et d’autres offres vous attendent.'],
  external_pending: ['external-link', 'À finaliser sur le site', 'Terminez votre candidature sur le site de l’entreprise, puis mettez à jour ce statut.'],
};
const TABS: [Tab, string][] = [
  ['apercu', 'Vue d’ensemble'],
  ['documents', 'Documents'],
  ['messages', 'Messages'],
  ['notes', 'Notes'],
];
type Tab = 'apercu' | 'documents' | 'messages' | 'notes';

/** 4-step progress: line between the first and last dots (12.5 % → 87.5 %), yellow up to the current step. */
function Timeline({ status }: { status: string }) {
  const p = PROGRESS[status] ?? 0;
  return (
    <View className="mt-4">
      <View className="absolute top-[17px] h-[3px] bg-line" style={{ left: '12.5%', right: '12.5%' }} />
      <View className="absolute top-[17px] h-[3px] bg-brand" style={{ left: '12.5%', width: `${(p / 3) * 75}%` }} />
      <View className="flex-row">
        {STEPS.map(([key, label, ic], i) => (
          <View key={key} className="flex-1 items-center">
            <View className={cn('h-9 w-9 items-center justify-center rounded-full', i < p ? 'bg-brand' : i === p ? 'border-2 border-brand bg-brand-soft' : 'border border-line bg-white')}>
              <Icon name={i < p ? 'check' : ic} size={16} strokeWidth={2.4} />
            </View>
            <Text className="mt-1.5 text-center text-[10.5px] font-semibold leading-tight">{label}</Text>
            <Text className="text-center text-[9.5px] text-muted">{i < p ? 'Fait' : i === p ? 'En ce moment' : 'À venir'}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function Card({ icon, title, right, children }: { icon: IconName; title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <View className="mt-3 rounded-[16px] border border-line bg-white p-3.5">
      {/* The title gives way to the button on its right (narrow Android screens): it wraps instead of pushing it out. */}
      <View className="flex-row items-center justify-between gap-2">
        <View className="min-w-0 flex-1 flex-row items-center gap-2.5">
          <Icon name={icon} size={20} />
          <Text accessibilityRole="header" className="flex-1 text-[14.5px] font-bold">
            {title}
          </Text>
        </View>
        {right}
      </View>
      {children}
    </View>
  );
}

function Events({ a, isExternal }: { a: Application; isExternal?: boolean }) {
  const safeSent = formatAppDate(a.sent);
  if (isExternal) {
    const items: [string, string, string, boolean][] =
      a.status === 'external_pending'
        ? [
            [
              'Redirection vers le site du recruteur',
              'Vous avez ouvert le lien externe de l’offre depuis Kenno.',
              safeSent,
              true,
            ],
            [
              'En attente de votre confirmation',
              'Indiquez ci-dessus si vous avez finalisé votre candidature sur le site de l’entreprise.',
              'À confirmer',
              false,
            ],
          ]
        : [
            [
              'Candidature confirmée sur le site externe',
              'Vous avez confirmé avoir postulé directement sur le site du recruteur.',
              safeSent,
              true,
            ],
            [
              'Redirection initiale depuis Kenno',
              'Ouverture de l’offre externe.',
              safeSent,
              false,
            ],
          ];
    return (
      <View className="mt-3 gap-3 pl-6">
        <View className="absolute bottom-2 left-[7px] top-2 w-[2px] bg-line" />
        {items.map(([t, s, d, first]) => (
          <View key={t}>
            <View
              className={cn(
                'absolute -left-6 top-0.5 h-4 w-4 rounded-full border-[3px] border-white',
                first ? 'bg-brand' : 'bg-[#AEB4BF]'
              )}
            />
            <View className="flex-row justify-between gap-2">
              <Text className="flex-1 text-[13px] font-bold">{t}</Text>
              <Text className="shrink-0 text-[11px] text-muted">{d}</Text>
            </View>
            <Text className="text-[12px] text-muted">{s}</Text>
          </View>
        ))}
      </View>
    );
  }
  const items: [string, string, string, boolean][] = [
    ['Candidature envoyée', 'Votre dossier a été envoyé avec succès.', safeSent, true],
  ];
  if ((PROGRESS[a.status] ?? 0) >= 1) items.push(['En cours d’étude', 'L’entreprise consulte votre profil.', safeSent, false]);
  if (a.status === 'interview') items.push(['Entretien proposé', 'Consultez vos messages pour fixer un créneau.', safeSent, false]);
  if (a.status === 'rejected') items.push(['Candidature non retenue', 'L’entreprise a choisi un autre profil.', safeSent, false]);
  return (
    <View className="mt-3 gap-3 pl-6">
      {/* ol::before — the vertical line behind the dots */}
      <View className="absolute bottom-2 left-[7px] top-2 w-[2px] bg-line" />
      {items.map(([t, s, d, first]) => (
        <View key={t}>
          <View className={cn('absolute -left-6 top-0.5 h-4 w-4 rounded-full border-[3px] border-white', first ? 'bg-brand' : 'bg-[#AEB4BF]')} />
          <View className="flex-row justify-between gap-2">
            <Text className="flex-1 text-[13px] font-bold">{t}</Text>
            <Text className="shrink-0 text-[11px] text-muted">{d}</Text>
          </View>
          <Text className="text-[12px] text-muted">{s}</Text>
        </View>
      ))}
    </View>
  );
}

function Panel({
  tab,
  a,
  j,
  c,
  isExternal,
  onTab,
  onOpenExternalUrl,
  onConfirmExternal,
  onDiscardExternal,
}: {
  tab: Tab;
  a: Application;
  j: Job;
  c: Company;
  isExternal: boolean;
  onTab: (t: Tab) => void;
  onOpenExternalUrl: () => void;
  onConfirmExternal: () => void;
  onDiscardExternal: () => void;
}) {
  const [note, setNote] = useState(() => store.get(`note:${a.id}`, ''));
  const cvName =
    store.get<{ name: string } | null>('cvImported', null)?.name || (a.job ? draft(a.job).cv?.name : '');
  const activeDocs: [string, string, string][] = [];
  if (!isExternal && cvName && cvName !== 'Mon_CV.pdf' && cvName !== 'CV_David_Ahouangbo.pdf') {
    activeDocs.push([cvName, 'CV transmis', cvName.endsWith('.docx') ? '#2F6FE4' : '#E5484D']);
  }
  const appDraft = !isExternal && a.job ? draft(a.job) : null;
  if (appDraft?.letter?.trim()) {
    activeDocs.push(['Lettre_motivation.pdf', 'Lettre personnalisée', '#2F6FE4']);
  }
  if (appDraft?.extraFiles) {
    for (const f of appDraft.extraFiles) {
      activeDocs.push([f.name, 'Pièce jointe', '#16A34A']);
    }
  }

  const externalFollowUpCard = (
    <Card icon="external-link" title="Candidature sur le site de l’entreprise">
      <Text className="mt-2 text-[12.5px] leading-snug text-muted">
        {a.status === 'external_pending'
          ? `Cette offre se postule directement sur le site externe de ${c.name}. Confirmez ci-dessous si vous avez envoyé votre dossier sur leur site afin de mettre à jour votre suivi.`
          : `Vous avez confirmé avoir postulé sur le site externe de ${c.name}. Les réponses du recruteur vous parviendront directement par e-mail ou téléphone.`}
      </Text>
      <View className="mt-3 flex-row flex-wrap gap-2">
        {a.status === 'external_pending' && (
          <Button
            className="h-9 px-3.5"
            textClassName="text-[12px]"
            left={<Icon name="check" size={15} strokeWidth={2.4} />}
            onPress={onConfirmExternal}
          >
            J’ai postulé sur leur site
          </Button>
        )}
        <Button
          variant="outline"
          className="h-9 px-3.5"
          textClassName="text-[12px]"
          left={<Icon name="external-link" size={15} strokeWidth={2.2} />}
          onPress={onOpenExternalUrl}
        >
          Rouvrir le site du recruteur
        </Button>
        {a.status === 'external_pending' && (
          <Button
            variant="ghost"
            className="h-9 px-3"
            textClassName="text-[12px] text-danger"
            left={<Icon name="trash-2" size={14} strokeWidth={2.2} color={colors.danger.DEFAULT} />}
            onPress={onDiscardExternal}
          >
            Je n’ai pas postulé
          </Button>
        )}
      </View>
    </Card>
  );

  const docs = isExternal ? (
    externalFollowUpCard
  ) : (
    <Card
      icon="file-text"
      title="Documents envoyés"
      right={
        <Button variant="ghost" className="h-8 px-3" textClassName="text-[11.5px]" left={<Icon name="pencil" size={14} strokeWidth={2.2} />} onPress={() => toast('Les documents d’une candidature envoyée ne peuvent plus être modifiés.')}>
          Voir et modifier
        </Button>
      }
    >
      <View className="mt-2.5">
        {activeDocs.length === 0 ? (
          <Text className="py-2 text-[12.5px] text-muted">Aucun document joint à cette candidature.</Text>
        ) : (
          <View className="gap-2">
            {activeDocs.map(([n, s, col]) => (
              <View key={n} className="flex-row items-center gap-3">
                <View className="h-9 w-7 items-center justify-center rounded-[4px]" style={{ backgroundColor: col }}>
                  <Text className="text-[7px] font-black text-[#fff]">{n.endsWith('pdf') ? 'PDF' : 'DOC'}</Text>
                </View>
                <View className="min-w-0 flex-1">
                  <Text className="text-[13px] font-semibold">{n}</Text>
                  <Text className="text-[11px] text-muted">{s}</Text>
                </View>
                <View className="h-7 flex-row items-center gap-1 rounded-full bg-success-soft px-2.5">
                  <Icon name="check" size={14} strokeWidth={2.6} color={colors.success.DEFAULT} />
                  <Text className="text-[11px] font-semibold text-success">Envoyé</Text>
                </View>
              </View>
            ))}
          </View>
        )}
      </View>
    </Card>
  );
  if (tab === 'documents') return docs;
  if (tab === 'messages')
    return (
      <Card icon="message-square" title="Historique et suivi">
        <Events a={a} isExternal={isExternal} />
      </Card>
    );
  if (tab === 'notes')
    return (
      <Card icon="notebook-pen" title="Mes notes">
        <TextInput
          multiline
          value={note}
          onChangeText={(v) => {
            setNote(v);
            store.set(`note:${a.id}`, v);
            if (isSignedIn()) {
              void backgroundSync(candidaturesApi.updateNote(a.id, v), 'Note');
            }
          }}
          placeholder="Nom du recruteur, questions à préparer, date de relance… (visible par vous seul)"
          placeholderTextColor={colors.faint}
          accessibilityLabel="Mes notes"
          className="mt-2.5 w-full rounded-[12px] bg-field p-3 text-[13px] text-ink"
          style={[inputStyle(), { height: 6 * 13 * 1.5 + 24, padding: 12, paddingVertical: 12, lineHeight: 13 * 1.5, textAlignVertical: 'top', marginBottom: 5 }]}
        />
        <Text className="mt-1 text-right text-[11px] text-muted">Enregistré automatiquement</Text>
      </Card>
    );
  const facts: [string, string][] = [
    ['Entreprise', c.name],
    ['Localisation', j.city],
    ['Type de contrat', j.contract],
    ['Salaire estimé', j.salary ? `${j.salary.replace(/ €/g, '')} €` : 'Non indiqué'],
    ['Mode de travail', j.mode],
    ['Publication', j.published ?? 'Récent'],
  ];
  return (
    <>
      {isExternal ? externalFollowUpCard : null}
      <Card
        icon="building-2"
        title="Informations sur l’offre"
        right={
          <Pressable accessibilityRole="button" accessibilityLabel="Voir l’offre" onPress={() => router.push(`/offre/${j.id}` as Href)}>
            <Icon name="chevron-right" size={20} />
          </Pressable>
        }
      >
        <Grid
          className="mt-3"
          items={facts}
          cols={3}
          gap={12}
          render={([k, v]) => (
            <View>
              <Text className="text-[10.5px] text-muted">{k}</Text>
              <Text className="text-[12px] font-medium">{v}</Text>
            </View>
          )}
        />
      </Card>
      {!isExternal ? docs : null}
      <Card
        icon="message-square"
        title="Historique et suivi"
        right={
          <Button variant="ghost" className="h-8 px-3" textClassName="text-[11.5px]" onPress={() => onTab('messages')}>
            Voir tout
          </Button>
        }
      >
        <Events a={a} isExternal={isExternal} />
      </Card>
    </>
  );
}

export function CandidatureDetailScreen({ id }: { id: string }) {
  const { md, bar } = useAppColumns('medium');
  const [tab, setTab] = useState<Tab>('apercu');
  const localFound = allApplications().find((x) => x.id === id);
  const [remoteA, setRemoteA] = useState<Application | null>(null);
  // Show the loader only when nothing local can be displayed while the backend answers; reset it per id during
  // render so the screen never paints a stale "not loading" state first.
  const needsRemote = isSignedIn() && !id.startsWith('app-') && !localFound;
  const [loading, setLoading] = useState(needsRemote);
  const [loadingFor, setLoadingFor] = useState(id);
  if (loadingFor !== id) {
    setLoadingFor(id);
    setLoading(needsRemote);
  }

  useEffect(() => {
    let mounted = true;
    if (isSignedIn() && !id.startsWith('app-')) {
      candidaturesApi
        .getApplication(id)
        .then((detail: any) => {
          if (mounted && detail && detail.id) {
            const jobId = typeof detail.job === 'string' ? detail.job : detail.job?.id || '';
            if (detail.job && typeof detail.job === 'object') {
              cacheRealJob(normalizeJob(detail.job));
            } else if (jobId) {
              jobsApi.getJobDetail(jobId).then((res) => {
                if (mounted && res?.job) {
                  cacheRealJob(res.job);
                  setRemoteA((prev) => (prev ? { ...prev } : prev));
                }
              }).catch(() => {});
            }
            const mapped: Application = {
              id: detail.id,
              job: jobId,
              status: normalizeAppStatus(detail.status, detail.kind),
              kind: detail.kind === 'external' ? 'external' : 'internal',
              applyUrl: detail.apply_url || detail.job?.apply_url || undefined,
              sent: formatAppDate(detail),
            };
            setRemoteA(mapped);
            const prevApps = store.get<Application[]>('myApplications', []);
            if (prevApps.some((x) => x.id === mapped.id)) {
              store.set(
                'myApplications',
                prevApps.map((x) => (x.id === mapped.id ? mapped : x))
              );
            }
            if (detail.candidate_note || detail.note) {
              store.set(`note:${detail.id}`, detail.candidate_note || detail.note);
            }
          }
        })
        .catch(() => {})
        .finally(() => {
          if (mounted) setLoading(false);
        });
    }
    return () => {
      mounted = false;
    };
  }, [id]);

  const rawA = remoteA || localFound;
  const a: Application | null = rawA
    ? {
        ...rawA,
        status: normalizeAppStatus(rawA.status, rawA.kind),
        sent: formatAppDate(rawA.sent),
      }
    : null;

  useEffect(() => {
    let mounted = true;
    const targetJobId = a?.job;
    if (targetJobId && !getCachedJob(targetJobId) && !targetJobId.startsWith('job-')) {
      jobsApi
        .getJobDetail(targetJobId)
        .then((res) => {
          if (mounted && res?.job) {
            cacheRealJob(res.job);
            setRemoteA((prev) => (prev ? { ...prev } : rawA ? { ...rawA } : null));
          }
        })
        .catch(() => {});
    }
    return () => {
      mounted = false;
    };
  }, [a?.job]);

  // Retirer la candidature : confirmation, puis retrait via API & local
  const onWithdraw = async () => {
    if (!a) return;
    if (a.status === 'rejected')
      return toast('Cette candidature est clôturée, il n’y a plus rien à retirer.');
    const jj = safeJob(a.job);
    const cc = safeCompany(jj);
    const ok = await confirm({
      icon: 'circle-x',
      title: 'Retirer cette candidature ?',
      message: `Vous retirez votre candidature pour « ${jj.short || jj.title} » chez ${cc.name}.`,
      cancelLabel: 'Annuler',
      confirmLabel: 'Retirer',
    });
    if (!ok) return;
    await withdrawApplication(a.job, a.id);
    toast('Candidature retirée.', 'success');
    router.replace('/candidatures' as Href);
  };
  const appJob = a ? safeJob(a.job) : null;
  const header = (
    <View style={{ paddingHorizontal: bar }}>
      <TopBar crumbs={[['Accueil', '/accueil'], ['Candidatures', '/candidatures'], [appJob ? appJob.short || appJob.title : 'Candidature']]}
        backTo="/candidatures"
        right={
          a ? (
            <IconButton soft className="h-9 w-9" accessibilityLabel="Retirer la candidature" onPress={onWithdraw}>
              <Icon name="ellipsis-vertical" size={20} />
            </IconButton>
          ) : undefined
        }
      />
    </View>
  );
  if (loading) {
    return (
      <AppPage width="medium" header={header}>
        <View className="py-16 items-center justify-center">
          <ActivityIndicator size="large" color={colors.brand.DEFAULT} />
        </View>
      </AppPage>
    );
  }
  if (!a) {
    return (
      <AppPage width="medium" header={header}>
        <Text className="p-8 text-center text-muted">Candidature introuvable.</Text>
      </AppPage>
    );
  }
  const j = safeJob(a.job);
  const c = safeCompany(j);
  const isExternal = Boolean(a.kind === 'external' || a.status === 'external_pending' || j.apply === 'external');
  const [hic, htitle, htext] =
    isExternal && a.status === 'sent'
      ? [
          'circle-check' as IconName,
          'Candidature externe confirmée',
          `Vous avez confirmé avoir postulé sur le site de ${c.name}. Surveillez vos e-mails pour la réponse du recruteur.`,
        ]
      : HEAD[a.status] || HEAD.sent;

  const openExternalOfferUrl = async () => {
    let targetUrl = a.applyUrl || (j as any).application_url || (j as any).apply_url;
    if (!targetUrl && j.id) {
      try {
        const res = await jobsApi.getJobDetail(j.id);
        targetUrl = (res?.job as any)?.application_url || (res?.detail as any)?.apply_url;
      } catch {}
    }
    if (targetUrl && (targetUrl.startsWith('http://') || targetUrl.startsWith('https://'))) {
      if (Platform.OS === 'web' && typeof window !== 'undefined') {
        window.open(targetUrl, '_blank', 'noopener,noreferrer');
      } else {
        Linking.openURL(targetUrl).catch(() => {});
      }
    } else {
      router.push(`/offre/${j.id}` as Href);
    }
  };

  const confirmExternalApp = async () => {
    try {
      if (isSignedIn() && !a.id.startsWith('app-')) {
        await candidaturesApi.confirmExternal(a.id);
      }
      const updated: Application = { ...a, status: 'sent', kind: 'external' };
      setRemoteA(updated);
      const prev = store.get<Application[]>('myApplications', []);
      store.set(
        'myApplications',
        prev.map((x) => (x.id === a.id || x.job === a.job ? updated : x))
      );
      toast('Candidature confirmée ! Votre suivi est à jour.', 'success');
    } catch {
      toast('Statut mis à jour en local.', 'info');
    }
  };

  const discardExternalApp = async () => {
    try {
      if (isSignedIn() && !a.id.startsWith('app-')) {
        await candidaturesApi.discardExternal(a.id);
      }
    } catch {}
    store.set(
      'myApplications',
      store.get<Application[]>('myApplications', []).filter((x) => x.id !== a.id && x.job !== a.job)
    );
    toast('Suivi de candidature externe retiré.', 'info');
    router.replace('/candidatures' as Href);
  };

  const relaunch = async () => {
    const key = `relaunched:${id}`;
    if (store.get(key, false)) return toast('Déjà relancé. Laissez-leur un peu de temps de souffler.', 'warning');
    store.set(key, true);
    if (isSignedIn()) {
      try {
        await candidaturesApi.relaunch(id);
      } catch {
        // offline/handled
      }
    }
    toast('Relance envoyée poliment au recruteur.', 'success');
  };

  return (
    <AppPage aside={<ApplyAside id={a.job} />}
      width="medium"
      header={header}
      bottomRow
      bottom={
        isExternal ? (
          a.status === 'external_pending' ? (
            <>
              <Button
                variant="outline"
                className={cn('h-[48px] border-brand', md ? ctaButton(md, false) : 'flex-1')}
                textClassName="text-[14px]"
                fit
                left={<Icon name="external-link" size={16} strokeWidth={2.2} />}
                onPress={openExternalOfferUrl}
              >
                Rouvrir le site
              </Button>
              <Button
                className={cn('h-[48px]', md ? ctaButton(md, false) : 'flex-[1.3]')}
                textClassName="text-[14px]"
                fit
                left={<Icon name="check" size={16} strokeWidth={2.4} />}
                onPress={confirmExternalApp}
              >
                J’ai postulé (Confirmer)
              </Button>
            </>
          ) : (
            <Button
              variant="outline"
              className={cn('h-[48px] border-brand', md ? ctaButton(md, false) : 'flex-1')}
              textClassName="text-[14px]"
              fit
              left={<Icon name="external-link" size={16} strokeWidth={2.2} />}
              onPress={openExternalOfferUrl}
            >
              Rouvrir l’offre sur le site du recruteur
            </Button>
          )
        ) : (
          <>
            <Button
              variant="outline"
              disabled={a.status === 'rejected'}
              className={cn('h-[48px] border-brand', md ? ctaButton(md, false) : 'flex-1')}
              textClassName="text-[14px]"
              fit
              left={<Icon name="send" size={16} strokeWidth={2.2} />}
              onPress={relaunch}
            >
              Relancer
            </Button>
            <Button
              className={cn('h-[48px]', md ? ctaButton(md, false) : 'flex-[1.3]')}
              textClassName="text-[14px]"
              fit
              left={<Icon name="copy" size={16} strokeWidth={2.2} />}
              onPress={() => toast('Choisissez une offre similaire : votre CV et votre lettre seront réutilisés.')}
            >
              Dupliquer la candidature
            </Button>
          </>
        )
      }
    >
      <Text accessibilityRole="header" className={`${typo.page} text-[25px]`}>
        Détail de la candidature
      </Text>
      <Text className="mt-1 text-[13.5px] leading-snug text-muted">Où en est votre candidature, et tout ce qui va avec.</Text>
      <View className="mt-4 flex-row items-center gap-3 rounded-[16px] border border-line bg-white p-3">
        <CompanyLogo company={c} size={46} rounded="rounded-[10px]" />
        <View className="min-w-0 flex-1">
          <Text className="text-[14px] font-bold">{j.short || j.title}</Text>
          <Text className="text-[12px] text-muted">{c.name}</Text>
          <View className="mt-0.5 flex-row flex-wrap gap-x-2.5">
            {(
              [
                ['map-pin', j.city],
                ['calendar', j.contract],
                ['building-2', j.mode],
              ] as [IconName, string][]
            ).map(([ic, t]) => (
              <View key={ic} className="flex-row items-center gap-1">
                <Icon name={ic} size={12} color={colors.muted} />
                <Text className="text-[11px] text-muted">{t}</Text>
              </View>
            ))}
          </View>
        </View>
        <Button
          variant="pill"
          className="h-8 shrink-0 bg-brand-soft px-3"
          textClassName="text-[11.5px]"
          right={<Icon name="external-link" size={14} strokeWidth={2.2} />}
          onPress={() => router.push(`/offre/${j.id}` as Href)}
        >
          Voir l’offre
        </Button>
      </View>
      <View className="mt-3 rounded-[16px] bg-brand-softer p-3.5">
        <View className="flex-row items-start gap-3">
          <View className="h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-soft">
            <Icon name={hic} size={20} strokeWidth={2.2} />
          </View>
          <View className="min-w-0 flex-1">
            <Text className="text-[14.5px] font-bold">{htitle}</Text>
            <Text className="text-[12px] leading-snug text-muted">{htext}</Text>
          </View>
          <View className="shrink-0 rounded-full bg-white px-2.5 py-1">
            <Text className="text-[10.5px]">Le {a.sent}</Text>
          </View>
        </View>
        {!isExternal ? <Timeline status={a.status} /> : null}
      </View>
      <View accessibilityRole="tablist" className="mt-4 flex-row gap-1 rounded-full bg-field p-1">
        {(isExternal
          ? ([
              ['apercu', 'Vue d’ensemble'],
              ['messages', 'Suivi'],
              ['notes', 'Mes notes'],
            ] as [Tab, string][])
          : TABS
        ).map(([t, label]) => {
          const on = t === tab;
          return (
            <Pressable key={t} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => setTab(t)} className={cn('h-9 flex-1 items-center justify-center rounded-full', on && 'bg-brand-soft')}>
              <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} className={cn('text-[12px]', on ? 'font-bold' : 'text-muted')}>
                {label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <Panel
        tab={tab}
        a={a}
        j={j}
        c={c}
        isExternal={isExternal}
        onTab={setTab}
        onOpenExternalUrl={openExternalOfferUrl}
        onConfirmExternal={confirmExternalApp}
        onDiscardExternal={discardExternalApp}
      />
    </AppPage>
  );
}
