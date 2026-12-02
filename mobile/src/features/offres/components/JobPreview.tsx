import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, ScrollView, View, useWindowDimensions } from 'react-native';

import type { Job } from '@/shared/types';
import { goToAuth, useSignedIn } from '@/shared/session';
import { colors, shadows } from '@/shared/theme/tokens';
import { Button, CompanyLogo, Icon, MatchIncomplete, MatchLocked, MatchRing, Text, type IconName } from '@/shared/ui';

import { jobsApi } from '../api';
import { getCachedJob } from '../cache';
import { SaveButton } from './JobParts';

const go = (href: string) => router.push(href as Href);

/** Chip row of the preview (jobPreview.js › chips): 28 px chips, 12 px text. */
function Chips({ items, outlined = false }: { items: string[]; outlined?: boolean }) {
  return (
    <View className="mt-2 flex-row flex-wrap gap-1.5">
      {items.map((s) => (
        <View key={s} className={`h-[28px] flex-row items-center rounded-full px-3 ${outlined ? 'border border-line bg-white' : 'bg-field'}`}>
          <Text className="text-[12px] font-medium">{s}</Text>
        </View>
      ))}
    </View>
  );
}

function Fact({ icon, text }: { icon: IconName; text: string }) {
  return (
    <View className="flex-row items-center gap-1.5">
      <Icon name={icon} size={16} color={colors.muted} />
      <Text className="text-[13.5px] text-muted">{text}</Text>
    </View>
  );
}

/**
 * Desktop preview of the selected offer, next to a job list, ≥ 1024 px (prototype jobPreview).
 * Same content family as the job detail screen (mockups #8 / #33), condensed.
 */
export function JobPreview({ id, job }: { id: string; job?: Job }) {
  const signedIn = useSignedIn();
  const baseJob = job ?? getCachedJob(id);
  const [fullJob, setFullJob] = useState<Job | null>(null);

  useEffect(() => {
    const targetId = baseJob?.id || id;
    const alreadyComplete = Boolean(baseJob?.description) && (baseJob?.missions?.length ?? 0) > 0;
    let cancelled = false;
    // Différé en microtâche : aucun setState synchrone dans le corps de l'effet (react-hooks/set-state-in-effect).
    Promise.resolve().then(() => {
      if (cancelled) return;
      setFullJob(null);
      if (!targetId || alreadyComplete) return;
      jobsApi
        .getJobDetail(targetId)
        .then((res) => {
          if (!cancelled && res?.job) setFullJob(res.job);
        })
        .catch(() => {});
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseJob?.id, id]);

  const j = fullJob ? { ...baseJob, ...fullJob, match: baseJob?.match ?? fullJob.match } : baseJob;
  if (!j) return null;
  const cj = j as any;
  const c = { name: j.company, logo: cj.companyLogo, sector: cj.companySector || 'Entreprise', rating: cj.companyRating ?? null };
  const external = j.apply === 'external';
  const description = j.description;
  const missions = j.missions ?? [];
  return (
    <View accessibilityLabel={`Aperçu de l’offre ${j.short || j.title}`} className="rounded-[20px] border border-line bg-white" style={{ boxShadow: shadows.card }}>
      <View className="border-b border-line p-6">
        <View className="flex-row items-start gap-3.5">
          <CompanyLogo company={c} size={56} rounded="rounded-[12px]" />
          <View className="min-w-0 flex-1">
            <Text className="font-display text-[16px] font-bold">{c.name}</Text>
            <View className="flex-row items-center gap-1.5">
              <Text className="text-[13px] text-muted">
                {c.sector}{c.rating !== null ? ` · ${c.rating.toFixed(1)}` : ''}
              </Text>
              {c.rating !== null && <Icon name="star" size={14} strokeWidth={1.5} color={colors.brand.DEFAULT} fill={colors.brand.DEFAULT} />}
            </View>
          </View>
          <SaveButton id={j.id} className="rounded-full border border-line" />
        </View>
        <Text className="mt-3 font-display text-[22px] font-bold leading-tight">{j.title}</Text>
        <View className="mt-3 flex-row flex-wrap gap-x-5 gap-y-1.5">
          <Fact icon="map-pin" text={`${j.city} · ${j.mode}`} />
          <Fact icon="briefcase-business" text={`${j.schedule} · ${j.contract}`} />
          <Fact icon="coins" text={j.salary || 'Salaire non indiqué'} />
        </View>
        <View className="mt-5 flex-row gap-2.5">
          <Button
            variant="pill"
            className="h-11 px-6"
            textClassName="text-[15px]"
            left={<Icon name="send" size={16} strokeWidth={2.2} />}
            onPress={() => go(external ? `/offre/${j.id}/redirection` : `/postuler/${j.id}`)}
          >
            Postuler
          </Button>
          <Button variant="outline" className="h-11 w-auto px-5" textClassName="text-[15px]" onPress={() => go(`/offre/${j.id}`)}>
            Voir l’offre complète
          </Button>
        </View>
      </View>
      <View className="gap-5 p-6">
        {signedIn ? (
          <>
            {typeof j.match === 'number' ? (
            <View className="flex-row items-center gap-4 rounded-[16px] bg-brand-softer p-4">
              <MatchRing value={j.match} size={84} stroke={9} label="Match" />
              <View className="min-w-0 flex-1">
                <Text className="font-display text-[16px] font-bold">{j.match >= 80 ? 'Super match !' : j.match >= 70 ? 'Bon match !' : 'Match correct'}</Text>
                <Text className="mt-1 text-[13px] leading-snug text-muted">
                  Vous cochez {j.skills.length} compétences demandées{j.missing.length ? ` et ${j.missing.length} restent à muscler` : ''}.
                </Text>
                <Text accessibilityRole="link" onPress={() => go(`/offre/${j.id}/match`)} className="mt-1.5 text-[13px] font-semibold text-brand-strong">
                  Comprendre ce score →
                </Text>
              </View>
            </View>
            ) : (
              <MatchIncomplete onComplete={() => go('/profil')} />
            )}
            <View>
              <View className="flex-row items-center gap-2">
                <Icon name="circle-check" size={18} strokeWidth={2.2} color={colors.success.DEFAULT} />
                <Text className="text-[14px] font-bold">Compétences validées</Text>
              </View>
              <Chips items={j.skills} />
              {j.missing.length > 0 && (
                <>
                  <View className="mt-4 flex-row items-center gap-2">
                    <Icon name="circle-alert" size={18} strokeWidth={2.2} color={colors.brand.strong} />
                    <Text className="text-[14px] font-bold">À muscler</Text>
                  </View>
                  <Chips items={j.missing} outlined />
                </>
              )}
            </View>
          </>
        ) : (
          <>
            <MatchLocked onSignup={() => goToAuth('inscription')} onLogin={() => goToAuth('connexion')} />
            <View>
              <View className="flex-row items-center gap-2">
                <Icon name="list-checks" size={18} strokeWidth={2.2} />
                <Text className="text-[14px] font-bold">Compétences demandées</Text>
              </View>
              <Chips items={[...j.skills, ...j.missing]} />
            </View>
          </>
        )}
        {description ? (
          <>
            <View>
              <Text className="text-[15px] font-bold">Description du poste</Text>
              <Text className="mt-1.5 text-[13.5px] leading-relaxed text-muted">{description}</Text>
            </View>
            {missions.length > 0 && (
              <View>
                <Text className="text-[15px] font-bold">Vos missions</Text>
                <View className="mt-1.5 gap-1.5">
                  {missions.map((m) => (
                    <View key={m} className="flex-row gap-2">
                      <View className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
                      <Text className="flex-1 text-[13.5px] text-muted">{m}</Text>
                    </View>
                  ))}
                </View>
              </View>
            )}
          </>
        ) : (
          <View className="rounded-[14px] border border-dashed border-line p-4">
            <Text className="text-[13px] text-muted">Chargement des détails de l’offre…</Text>
          </View>
        )}
      </View>
    </View>
  );
}

/** Empty state of the preview column (prototype emptyPreview). */
export function EmptyPreview() {
  return (
    <View className="rounded-[20px] border border-dashed border-line p-10">
      <Text className="text-center text-[14px] text-muted">Aucune offre à afficher. Élargissez votre recherche pour voir un aperçu ici.</Text>
    </View>
  );
}

/**
 * Sticky right-hand column holding the preview, ≥ 1024 px (prototype previewPane: lg:sticky lg:top-[88px],
 * max-height 100dvh − 108 px, own scroll). `top` = distance from the top of the page's scroll area
 * (88 under a navbar laid over the page, 20 under a regular navbar — both are 88 px from the window top).
 */
export function PreviewPane({ id, job, top }: { id: string; job?: Job; top: number }) {
  const { height } = useWindowDimensions();
  return (
    <View style={[{ flex: 5, minWidth: 0 }, Platform.OS === 'web' ? ({ position: 'sticky', top } as object) : null]}>
      <ScrollView style={{ maxHeight: height - 108 }} className="rounded-[20px]" showsVerticalScrollIndicator={false}>
        {job || id ? <JobPreview id={id} job={job} /> : <EmptyPreview />}
      </ScrollView>
    </View>
  );
}
