/**
 * Job details — mockups #8 (Aperçu: match + compétences clés), #33 (description sections), #32 (Match),
 * #38 (Entreprise), #37 (Avis). Prototype frontend/js/pages/p08-offre.js · route /offre/:id/:tab?
 * < 1024 px: tabs + bottom action bar · ≥ 1024 px: content + sticky side panel (company, match, actions).
 */
import { Image } from 'expo-image';
import { Link, router, type Href } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { shareJob } from '@/features/offres/share';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { publicSiteOrigin } from '@/shared/api/client';
import type { components } from '@/shared/api/schema';
import type { Company, Job } from '@/shared/types';
import { centred, useColumnPadding } from '@/shared/layout';
import { goToAuth, isSignedIn, requireAccount, useSignedIn } from '@/shared/session';
import { store } from '@/shared/storage';
import { backgroundSync } from '@/shared/sync';
import { colors, shadows } from '@/shared/theme/tokens';
import { Button, CompanyLogo, Icon, IconButton, MatchIncomplete, MatchLocked, MatchRing, Text, TopBar, cn, toast, typo, useBreakpoint, type IconName } from '@/shared/ui';

import { Sheet } from '@/features/profil/components/Sheet';

import { htmlToPlainText, jobsApi } from '../api';
import { getCachedJob } from '../cache';
import { savedApi } from '../savedApi';
import { Bookmark } from '../components/JobParts';
import {
  isCompanyHidden,
  isReported,
  REPORT_REASONS,
  reportJob,
  toggleHiddenCompany,
} from '../moderation';
import { toggleSaved, useSaved } from '../saved';

const TABS: [Tab, string][] = [
  ['apercu', 'Aperçu'],
  ['match', 'Match'],
  ['entreprise', 'Entreprise'],
  ['avis', 'Avis'],
];
type Tab = 'apercu' | 'match' | 'entreprise' | 'avis';

const go = (href: string) => router.push(href as Href);
const locked = <MatchLocked onSignup={() => goToAuth('inscription')} onLogin={() => goToAuth('connexion')} />;
const incomplete = <MatchIncomplete onComplete={() => router.push('/profil' as Href)} />;

/** Chips of a skill group, max 5 then « +N », indented under the group title (prototype chipRow). */
function ChipRow({ items, max = 5 }: { items: string[]; max?: number }) {
  const shown = items.slice(0, max);
  const more = items.length - shown.length;
  const chip = (label: string) => (
    <View key={label} className="h-[28px] flex-row items-center rounded-full border border-line bg-white px-3">
      <Text className="text-[12px] font-medium">{label}</Text>
    </View>
  );
  return (
    <View className="mt-1.5 flex-row flex-wrap gap-1.5 pl-7">
      {shown.map(chip)}
      {more > 0 && chip(`+${more}`)}
    </View>
  );
}

function GroupTitle({ icon, color = colors.ink, label }: { icon: IconName; color?: string; label: string }) {
  return (
    <View className="mt-3 flex-row items-center gap-2">
      <Icon name={icon} size={20} strokeWidth={2.2} color={color} />
      <Text className="text-[13px]">{label}</Text>
    </View>
  );
}

function SkillGroups({ j }: { j: Job }) {
  const signedIn = useSignedIn();
  // Un « bonus apprécié » déjà validé ou à muscler ne doit pas réapparaître : on retire les doublons.
  const shownLower = new Set([...j.skills, ...j.missing].map((s) => s.toLowerCase()));
  const nice = j.nice.filter((n) => !shownLower.has(n.toLowerCase()));
  // Signed out there is no profile to compare with: list what the offer asks for.
  if (!signedIn) {
    return (
      <>
        <GroupTitle icon="list-checks" label={`Compétences demandées (${j.skills.length + j.missing.length})`} />
        <ChipRow items={[...j.skills, ...j.missing]} />
        {nice.length > 0 && (
          <>
            <GroupTitle icon="info" color="#6B7280" label={`Bonus appréciés (${nice.length})`} />
            <ChipRow items={nice} />
          </>
        )}
      </>
    );
  }
  const group = (icon: IconName, color: string, label: string, items: string[]) =>
    items.length > 0 && (
      <View key={label}>
        <GroupTitle icon={icon} color={color} label={`${label} (${items.length})`} />
        <ChipRow items={items} />
      </View>
    );
  return (
    <>
      {group('circle-check', '#16A34A', 'Compétences validées', j.skills)}
      {group('circle-alert', '#E8A800', 'À muscler', j.missing)}
      {group('info', '#6B7280', 'Bonus appréciés', nice)}
    </>
  );
}

function MatchSummary({ j, label = 'Voir le détail du match', onDetail }: { j: Job; label?: string; onDetail: () => void }) {
  if (!useSignedIn()) return locked;
  if (typeof j.match !== 'number') return incomplete;
  const quality = j.match >= 80 ? 'Super match !' : j.match >= 60 ? 'Bon match !' : j.match >= 25 ? 'Match moyen' : 'Match faible';
  return (
    <View className="flex-row items-center gap-4 rounded-[18px] bg-brand-softer p-4">
      <MatchRing value={j.match} size={100} stroke={10} label="Match" />
      <View className="min-w-0 flex-1">
        <Text className="font-display text-[17px] font-bold">{quality}</Text>
        <Text className="mt-1 text-[13px] leading-snug text-muted">
          Vous cochez {j.skills.length} compétences demandées{j.missing.length ? ` et ${j.missing.length} restent à muscler` : ''}.
        </Text>
        <Button variant="pill" className="mt-2.5 h-auto min-h-9 self-start px-4 py-1.5" textClassName="text-center text-[13px]" right={<Icon name="arrow-right" size={16} strokeWidth={2.4} />} onPress={onDetail}>
          {label}
        </Button>
      </View>
    </View>
  );
}

/** Card section with a round icon (prototype section()); collapsible ones fold with a chevron. */
function Section({ icon, title, children, collapsible = false }: { icon: IconName; title: string; children: ReactNode; collapsible?: boolean }) {
  const [open, setOpen] = useState(true);
  return (
    <View className="mt-3 rounded-[18px] border border-line bg-white p-4">
      <View className="flex-row items-center gap-3">
        <View className="h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-soft">
          <Icon name={icon} size={20} />
        </View>
        <Text accessibilityRole="header" className="flex-1 font-display text-[16px] font-bold">
          {title}
        </Text>
        {collapsible && (
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={open ? 'Replier' : 'Déplier'} onPress={() => setOpen(!open)}>
            <Icon name={open ? 'chevron-up' : 'chevron-down'} size={20} strokeWidth={2.2} />
          </Pressable>
        )}
      </View>
      {open && <View className="mt-2">{children}</View>}
    </View>
  );
}

function Bullets({ items }: { items: string[] }) {
  return (
    <View className="gap-1.5">
      {items.map((t) => (
        <View key={t} className="flex-row gap-2">
          <View className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
          <Text className="flex-1 text-[13.5px] leading-snug text-muted">{t}</Text>
        </View>
      ))}
    </View>
  );
}

function TabApercu({ j, onMatch }: { j: Job; onMatch: () => void }) {
  return (
    <>
      <MatchSummary j={j} onDetail={onMatch} />
      <Text accessibilityRole="header" className={`mt-5 ${typo.section}`}>
        Compétences clés
      </Text>
      <SkillGroups j={j} />
      {!j.description ? (
        <View className="mt-4 rounded-[16px] border border-dashed border-line p-4">
          <Text className="text-[13px] text-muted">La description complète de cette offre n’est pas incluse dans la démo. Elle s’affichera ici une fois l’application connectée aux offres réelles.</Text>
        </View>
      ) : (
        <>
          <Section icon="file-text" title="Description du poste">
            <Text className="text-[13.5px] leading-relaxed text-muted">{j.description}</Text>
          </Section>
          {(j.missions?.length ?? 0) > 0 && (
            <Section icon="list" title="Vos missions">
              <Bullets items={j.missions ?? []} />
            </Section>
          )}
          {(j.profile?.length ?? 0) > 0 && (
            <Section icon="user-round" title="Profil recherché">
              <Bullets items={j.profile ?? []} />
            </Section>
          )}
          {(j.offer?.length ?? 0) > 0 && (
            <Section icon="gift" title="Ce qu’on vous offre">
              <View className="gap-3">
                {(j.offer ?? []).map(([ic, t, s]) => (
                  <View key={t} className="flex-row gap-3">
                    <View className="h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-soft">
                      <Icon name={ic as IconName} size={18} />
                    </View>
                    <View className="min-w-0 flex-1">
                      <Text className="text-[13.5px] font-semibold">{t}</Text>
                      <Text className="text-[12px] text-muted">{s}</Text>
                    </View>
                  </View>
                ))}
              </View>
            </Section>
          )}
        </>
      )}
    </>
  );
}

function TabMatch({ j, onMatch }: { j: Job; onMatch: () => void }) {
  const signedIn = useSignedIn();
  if (!signedIn || typeof j.match !== 'number') {
    return (
      <>
        {signedIn ? incomplete : locked}
        <Text accessibilityRole="header" className={`mt-5 ${typo.section}`}>
          Ce que demande l’offre
        </Text>
        <SkillGroups j={j} />
      </>
    );
  }
  // Comparaison intelligente profil ↔ offre : atouts (ce qui colle) vs écarts (ce qui manque), tirés des vraies données.
  const good = j.match >= 60;
  const ratioOf = new Map<string, number>((j.details || []).map(([l, v, m]) => [String(l), Number(m) ? Number(v) / Number(m) : 0]));
  const strengths: string[] = [];
  const gaps: string[] = [];
  if (j.skills.length) strengths.push(`Vous cochez ${j.skills.length} compétence${j.skills.length > 1 ? 's' : ''} demandée${j.skills.length > 1 ? 's' : ''} : ${j.skills.slice(0, 5).join(', ')}`);
  if (j.missing.length) gaps.push(`${j.missing.length} compétence${j.missing.length > 1 ? 's' : ''} à acquérir : ${j.missing.slice(0, 5).join(', ')}`);
  for (const line of j.why || []) {
    const ratio = ratioOf.get(line.split(' : ')[0]) ?? 0.5;
    (ratio >= 0.6 ? strengths : gaps).push(line);
  }
  const details = j.details || [
    ['Compétences', Math.round(j.match / 10), 10],
    ['Localisation', 4, 5],
    ['Type de contrat', 5, 5],
  ];
  return (
    <>
      <MatchSummary j={j} label="Comment on calcule ?" onDetail={onMatch} />
      <Section icon="sparkles" title={good ? 'Pourquoi cette offre vous correspond' : 'Ce qui colle — et ce qui manque'} collapsible>
        <View className="gap-2.5">
          {strengths.length > 0 && (
            <View className="gap-1.5">
              {strengths.map((w) => (
                <View key={w} className="flex-row gap-2">
                  <View className="mt-px">
                    <Icon name="circle-check" size={18} strokeWidth={2.2} color={colors.success.DEFAULT} />
                  </View>
                  <Text className="flex-1 text-[13px]">{w}</Text>
                </View>
              ))}
            </View>
          )}
          {gaps.length > 0 && (
            <View className="gap-1.5">
              {gaps.map((w) => (
                <View key={w} className="flex-row gap-2">
                  <View className="mt-px">
                    <Icon name="circle-alert" size={18} strokeWidth={2.2} color="#E8A800" />
                  </View>
                  <Text className="flex-1 text-[13px]">{w}</Text>
                </View>
              ))}
            </View>
          )}
          {strengths.length === 0 && gaps.length === 0 && (
            <Text className="text-[13px] text-muted">Complétez votre profil pour une comparaison détaillée.</Text>
          )}
        </View>
      </Section>
      <Section icon="clipboard-list" title="Détail du matching" collapsible>
        <View className="gap-2.5">
          {details.map(([label, v, max]) => (
            <View key={label} className="flex-row items-center gap-2">
              <Text className="w-[96px] text-[12.5px]">{label}</Text>
              <View className="h-2 flex-1 overflow-hidden rounded-full bg-field">
                <View className={cn('h-full rounded-full', v / max >= 0.75 ? 'bg-success' : 'bg-brand')} style={{ width: `${(v / max) * 100}%` }} />
              </View>
              <Text className="w-[34px] text-right text-[12.5px] text-muted">
                {v}/{max}
              </Text>
            </View>
          ))}
        </View>
      </Section>
      <Section icon="star" title="Répartition des compétences" collapsible>
        {/* CSS margin collapsing: the first group title's mt-3 merges with the section body's mt-2 (12 px, not 20). */}
        <View className="-mt-2">
          <SkillGroups j={j} />
        </View>
      </Section>
      <Text className="mt-3 text-center text-[11.5px] text-muted">Score indicatif : il compare votre profil à l’offre, il ne prédit pas la décision du recruteur.</Text>
    </>
  );
}

function CompanyFact({ icon, label, value }: { icon: IconName; label: string; value?: string }) {
  return (
    <View className="flex-1 flex-row gap-1.5">
      <Icon name={icon} size={20} />
      <Text className="flex-1 text-[11.5px]">
        {label}
        {'\n'}
        <Text className="text-[11.5px] font-bold">{value}</Text>
      </Text>
    </View>
  );
}

function TabEntreprise({ c, followed, onFollow, onOpenPhoto }: { c: Company; followed: boolean; onFollow: () => void; onOpenPhoto: (i: number) => void }) {
  return (
    <>
      <View className="rounded-[18px] border border-line bg-white p-4">
        <View className="flex-row items-center gap-3">
          <CompanyLogo company={c} size={60} rounded="rounded-[14px]" />
          <View className="min-w-0 flex-1">
            <Text className="font-display text-[17px] font-bold">{c.name}</Text>
            <Text className="text-[12.5px] text-muted">
              {c.sector}
              {'\n'}
              {c.size}
            </Text>
          </View>
          <Button
            variant="pill"
            className={cn('h-10 px-4', followed && 'border border-line bg-white')}
            textClassName="text-[13.5px]"
            left={<Icon name={followed ? 'check' : 'plus'} size={16} strokeWidth={2.6} />}
            onPress={onFollow}
          >
            {followed ? 'Suivie' : 'Suivre'}
          </Button>
        </View>
        {c.about ? (
          <>
            <Text className="mt-3 text-[13.5px] leading-relaxed text-muted">{c.about}</Text>
            <View className="mt-3 flex-row gap-2 border-t border-line pt-3">
              <CompanyFact icon="building-2" label="Fondée en" value={c.founded} />
              <CompanyFact icon="map-pin" label="Siège social" value={c.hq} />
              <CompanyFact icon="globe" label="Site web" value={c.website} />
            </View>
          </>
        ) : (
          <Text className="mt-3 text-[13px] text-muted">La fiche détaillée de cette entreprise n’est pas incluse dans la démo.</Text>
        )}
      </View>
      {c.photoUrls && c.photoUrls.length > 0 && (
        <View className="mt-3 rounded-[18px] border border-line bg-white p-4">
          <View className="flex-row items-center justify-between">
            <Text accessibilityRole="header" className={typo.section}>
              Photos de l’entreprise
            </Text>
            {c.photoUrls.length > 4 && (
              <Pressable accessibilityRole="button" onPress={() => onOpenPhoto(0)} className="flex-row items-center gap-1">
                <Text className="text-[13px] font-semibold text-brand-strong">Voir tout</Text>
                <Icon name="chevron-right" size={16} strokeWidth={2.4} color={colors.brand.strong} />
              </Pressable>
            )}
          </View>
          <View className="mt-3 flex-row gap-1.5">
            {c.photoUrls.slice(0, 4).map((p, i) => (
              <Pressable key={p.url} accessibilityRole="imagebutton" accessibilityLabel={p.caption || `Photo ${i + 1} de ${c.name}`} onPress={() => onOpenPhoto(i)} style={{ flex: i === 3 ? 0.6 : 1 }}>
                <Image source={{ uri: p.url }} contentFit="cover" className="rounded-[10px]" style={{ height: 62, width: '100%' }} />
              </Pressable>
            ))}
          </View>
        </View>
      )}
      {!!(c.values?.length || c.perks?.length) && (
        <>
          <Section icon="handshake" title="Culture et valeurs">
            <View className="flex-row flex-wrap gap-1.5">
              {(c.values ?? []).map((v) => (
                <View key={v} className="h-[28px] flex-row items-center rounded-full bg-field px-3">
                  <Text className="text-[12px] font-medium">{v}</Text>
                </View>
              ))}
            </View>
          </Section>
          <Section icon="gift" title="Avantages">
            {/* grid-cols-2 gap-x-3: each half keeps 6 px of the 12 px gap. */}
            <View className="flex-row flex-wrap gap-y-2.5">
              {(c.perks ?? []).map(([ic, t], i) => (
                <View key={t} className={cn('w-1/2 flex-row items-center gap-2', i % 2 ? 'pl-1.5' : 'pr-1.5')}>
                  <Icon name={ic as IconName} size={16} />
                  <Text className="text-[12.5px]">{t}</Text>
                </View>
              ))}
            </View>
          </Section>
        </>
      )}
    </>
  );
}

/** Five stars, half star allowed; empty stars are filled with the line colour (prototype stars()). */
function Stars({ n, size = 16 }: { n: number; size?: number }) {
  return (
    <View className="flex-row">
      {[1, 2, 3, 4, 5].map((i) => {
        const full = n >= i;
        const half = !full && n >= i - 0.5;
        return <Icon key={i} name={half ? 'star-half' : 'star'} size={size} strokeWidth={1.5} color={full || half ? colors.brand.DEFAULT : colors.line} fill={full || half ? colors.brand.DEFAULT : colors.line} />;
      })}
    </View>
  );
}

function TabAvis({ c, pending, unavailable }: { c: Company; pending: boolean; unavailable: boolean }) {
  const r = c.reviews;
  const [order, setOrder] = useState(() => store.get('reviewOrder', 'recent'));
  if (!r) {
    return (
      <View className="items-center rounded-[18px] border border-dashed border-line p-6">
        <Text className="font-display text-[16px] font-bold">{pending ? 'Chargement des avis…' : unavailable ? 'Avis indisponibles' : 'Pas encore d’avis'}</Text>
      </View>
    );
  }
  const items = order === 'best' ? [...r.items].sort((a, b) => b.stars - a.stars) : r.items;
  return (
    <>
      <View className="flex-row gap-4 rounded-[18px] border border-line bg-white p-4">
        <View className="shrink-0">
          <Text className="font-display text-[40px] font-black leading-none">{r.average}</Text>
          <View className="mt-1.5">
            <Stars n={r.average} />
          </View>
          <Text className="mt-1.5 text-[11px] text-muted">Sur {r.total} avis</Text>
        </View>
        <View className="flex-1 gap-1.5">
          {r.distribution.map((p, i) => (
            <View key={i} className="flex-row items-center gap-2">
              <Text className="w-[52px] text-[11px]">
                {5 - i} étoile{5 - i > 1 ? 's' : ''}
              </Text>
              <View className="h-2 flex-1 overflow-hidden rounded-full bg-field">
                <View className="h-full rounded-full bg-brand" style={{ width: `${p}%` }} />
              </View>
              <Text className="w-[30px] text-right text-[11px] text-muted">{p}%</Text>
            </View>
          ))}
        </View>
      </View>
      {unavailable && <Text className="mt-3 text-muted">Les commentaires sont momentanément indisponibles.</Text>}
      <View className="mt-5 flex-row items-center justify-between">
        <Text accessibilityRole="header" className={typo.section}>
          Avis sur l’entreprise
        </Text>
        <View className="flex-row items-center gap-2">
          <Text className="text-[12px] text-muted">Trier par</Text>
          <Pressable
            accessibilityRole="combobox"
            accessibilityLabel="Trier les avis"
            onPress={() => setOrder(store.set('reviewOrder', order === 'best' ? 'recent' : 'best'))}
            className="h-8 flex-row items-center gap-1.5 rounded-full border border-line bg-white px-3"
          >
            <Text className="text-[12px] font-medium">{order === 'best' ? 'Les mieux notés' : 'Les plus récents'}</Text>
            <Icon name="chevron-down" size={12} strokeWidth={2.4} />
          </Pressable>
        </View>
      </View>
      <View className="mt-3 gap-3">
        {items.map((a) => (
          <View key={a.id} className="rounded-[18px] border border-line bg-white p-4">
            <View className="flex-row items-start gap-3">
              <View className="h-11 w-11 shrink-0 items-center justify-center rounded-full" style={{ backgroundColor: a.tint }}>
                <Text className="font-bold">{a.initials}</Text>
              </View>
              <View className="min-w-0 flex-1">
                <Text className="text-[14px] font-bold">{a.name}</Text>
                <Text className="text-[11.5px] text-muted">{a.role}</Text>
                <View className="mt-1">
                  <Stars n={a.stars} size={15} />
                </View>
              </View>
              <Text className="text-[11px] text-muted">{a.date}</Text>
            </View>
            <Text className="mt-2 text-[13px] leading-relaxed">{a.text}</Text>
            <View className="mt-2.5 flex-row flex-wrap gap-1.5">
              {a.tags.map((t) => (
                <View key={t} className="h-[26px] flex-row items-center rounded-full bg-field px-2.5">
                  <Text className="text-[11px] font-medium">{t}</Text>
                </View>
              ))}
            </View>
          </View>
        ))}
      </View>
    </>
  );
}

function Fact({ icon, line1, line2, muted = true, className = '' }: { icon: IconName; line1: string; line2: string; muted?: boolean; className?: string }) {
  return (
    <View className={cn('flex-row items-start gap-2', className)}>
      <Icon name={icon} size={20} />
      <Text className="text-[12px]">
        {line1}
        {'\n'}
        <Text className={cn('text-[12px]', muted && 'text-muted')}>{line2}</Text>
      </Text>
    </View>
  );
}

/** Desktop side panel ≥ 1024 px: company, match and the actions of the bottom bar (prototype sidePanel). */
function SidePanel({ j, c, saved, onApply, onSave }: { j: Job; c: Company; saved: boolean; onApply: () => void; onSave: () => void }) {
  const signedIn = useSignedIn();
  return (
    <View accessibilityLabel="Actions sur l’offre" className="w-[320px] gap-4" style={Platform.OS === 'web' ? ({ position: 'sticky', top: 20 } as object) : undefined}>
      <View className="rounded-[20px] border border-line bg-white p-5" style={{ boxShadow: shadows.card }}>
        <View className="flex-row items-center gap-3">
          <CompanyLogo company={c} size={48} rounded="rounded-[12px]" />
          <View className="min-w-0 flex-1">
            <Text className="font-display text-[16px] font-bold">{c.name}</Text>
            <Text numberOfLines={1} className="text-[12.5px] text-muted">
              {c.sector} · {c.size}
            </Text>
          </View>
        </View>
        {signedIn && typeof j.match === 'number' ? (
          <View className="mt-4 flex-row items-center gap-3 rounded-[16px] bg-brand-softer p-3">
            <MatchRing value={j.match} size={64} stroke={7} />
            <Text className="flex-1 text-[13px] leading-snug">
              <Text className="text-[13px] font-bold leading-snug">{j.match >= 80 ? 'Super match' : j.match >= 60 ? 'Bon match' : j.match >= 25 ? 'Match moyen' : 'Match faible'}</Text>
              {'\n'}
              <Text className="text-[13px] leading-snug text-muted">
                {j.skills.length} compétences validées{j.missing.length ? `, ${j.missing.length} à muscler` : ''}
              </Text>
            </Text>
          </View>
        ) : signedIn ? (
          <View className="mt-4">
            <MatchIncomplete compact onComplete={() => router.push('/profil' as Href)} />
          </View>
        ) : (
          <View className="mt-4">
            <MatchLocked compact onSignup={() => goToAuth('inscription')} onLogin={() => goToAuth('connexion')} />
          </View>
        )}
        <Button className="mt-4 h-12" textClassName="text-[15px]" left={<Icon name="send" size={20} strokeWidth={2.2} />} onPress={onApply}>
          Postuler
        </Button>
        <Button variant="outline" className="mt-2.5 h-12" left={<Bookmark filled={saved} color={colors.ink} />} onPress={onSave}>
          {saved ? 'Enregistrée' : 'Enregistrer'}
        </Button>
        <Text className="mt-3 text-center text-[12px] text-muted">
          Candidature en quelques clics · publiée le {j.published}
        </Text>
      </View>
    </View>
  );
}

export function OffreScreen({ id, tab }: { id: string; tab?: string }) {
  const { width } = useWindowDimensions();
  const { md, lg } = useBreakpoint();
  const insets = useSafeAreaInsets();
  const column = useColumnPadding('app');
  // Desktop site (≥ 1024 px): the 1280 px column of the other pages.
  const pad = lg ? centred(width, 1280, 32) : column;
  const [j, setJ] = useState<Job | null>(() => getCachedJob(id) || null);
  const [loading, setLoading] = useState(!getCachedJob(id));
  const [loadError, setLoadError] = useState<string | null>(null);
  const [companyData, setCompanyData] = useState<{
    slug: string;
    profile: components['schemas']['CompanyOut'] | null;
    reviews: components['schemas']['Review'][] | null;
  }>();
  const [gallery, setGallery] = useState<number | null>(null);

  useEffect(() => {
    let mounted = true;
    const loadDetail = async () => {
      try {
        setLoading(true);
        const res = await jobsApi.getJobDetail(id);
        if (mounted && res && res.job) {
          const realJob = res.job;
          if (isSignedIn()) {
            try {
              const matchRes = await jobsApi.getJobMatch(id);
              if (matchRes) {
                realJob.match = typeof matchRes.score === 'number' ? matchRes.score : realJob.match;
                const anyMatch = matchRes as any;
                // IMPORTANT : on écrit la liste réelle, même VIDE. Sinon, si le candidat ne coche aucune
                // compétence, on garderait les compétences DEMANDÉES affichées comme « validées » (faux).
                if (Array.isArray(anyMatch.skills_matched)) {
                  realJob.skills = anyMatch.skills_matched;
                }
                if (Array.isArray(anyMatch.skills_missing)) {
                  realJob.missing = anyMatch.skills_missing;
                }
                if (Array.isArray(anyMatch.components)) {
                  realJob.details = anyMatch.components.map((c: any) => [c.label, c.score, c.weight]);
                  realJob.why = anyMatch.components.filter((c: any) => c.detail).map((c: any) => `${c.label} : ${c.detail}`);
                }
              }
            } catch {
              // ignore
            }
          }
          setJ(realJob);
        }
      } catch {
        if (!getCachedJob(id)) {
          setLoadError("Impossible de charger l'offre.");
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };
    loadDetail();
    return () => {
      mounted = false;
    };
  }, [id]);

  const companySlug = (j as (Job & { companySlug?: string }) | null)?.companySlug;
  useEffect(() => {
    if (!companySlug) return;
    let active = true;
    void Promise.allSettled([jobsApi.getCompany(companySlug), jobsApi.getCompanyReviews(companySlug)])
      .then(([profile, reviews]) => {
        if (!active) return;
        setCompanyData({
          slug: companySlug,
          profile: profile.status === 'fulfilled' ? profile.value : null,
          reviews: reviews.status === 'fulfilled' ? reviews.value.results : null,
        });
      });
    return () => { active = false; };
  }, [companySlug]);

  const currentCompany = companyData?.slug === companySlug ? companyData : undefined;
  const profile = currentCompany?.profile;
  const companyPhotos = (profile?.photos ?? []).flatMap(({ url, caption }) =>
    typeof url === 'string' ? [{ url, caption: typeof caption === 'string' ? caption : undefined }] : [],
  );

  const [active, setActive] = useState<Tab>(TABS.some(([t]) => t === tab) ? (tab as Tab) : 'apercu');
  // Like the prototype (history.replaceState), the address follows the tab without a new history entry.
  const show = (t: Tab) => {
    setActive(t);
    if (Platform.OS === 'web') window.history.replaceState(null, '', `/offre/${id}${t === 'apercu' ? '' : `/${t}`}`);
  };
  const [followed, setFollowed] = useState(() => store.get<string[]>('followed', []));
  // Signaler l'offre / masquer l'entreprise (prototype p08) — gardé sur l'appareil, géré dans Paramètres.
  const [sheet, setSheet] = useState<'menu' | 'report' | null>(null);
  const [reason, setReason] = useState(REPORT_REASONS[0]);
  const [reported, setReported] = useState(() => isReported(id));
  const [hidden, setHidden] = useState(() => isCompanyHidden(j?.company ?? ''));
  const saved = useSaved(id);

  if (loading && !j) {
    return (
      <View className="flex-1 bg-canvas" style={{ paddingTop: md ? 0 : insets.top }}>
        <TopBar title="Chargement..." backTo="/rechercher" />
        <View className="flex-1 items-center justify-center p-8">
          <ActivityIndicator size="large" color={colors.brand.DEFAULT} />
          <Text className="mt-3 text-[14px] text-muted">Chargement des détails de l’offre...</Text>
        </View>
      </View>
    );
  }

  if (!j) {
    return (
      <View className="flex-1 bg-canvas" style={{ paddingTop: md ? 0 : insets.top }}>
        <TopBar title="Offre" backTo="/rechercher" />
        <View className="flex-1 items-center justify-center p-8">
          <Text className="font-display text-[20px] font-bold">Offre introuvable</Text>
          <Text className="mt-2 text-center text-[14px] text-muted">Elle a peut-être été pourvue (bravo à l’heureux élu).</Text>
          <Button className="mt-6" onPress={() => go('/rechercher')}>
            Chercher d’autres offres
          </Button>
        </View>
      </View>
    );
  }
  const cj = j as any;
  const totalReviews = profile?.reviews_count ?? 0;
  const rating = profile ? profile.rating : cj.companyRating ?? null;
  const reviews = totalReviews > 0 && profile?.rating != null ? {
    average: profile.rating,
    total: totalReviews,
    distribution: [5, 4, 3, 2, 1].map((stars) =>
      Math.round((Number(profile.stars_breakdown[String(stars)] ?? 0) * 100) / totalReviews),
    ),
    items: (currentCompany?.reviews ?? []).map((review) => ({
      id: review.id,
      name: review.author_name,
      initials: review.author_name.split(' ').slice(0, 2).map((part) => part.charAt(0)).join(''),
      tint: colors.brand.soft,
      role: review.role ?? '',
      date: review.created_at.slice(0, 10),
      stars: review.stars,
      text: [review.title, review.body].filter(Boolean).join('\n'),
      tags: Array.isArray(review.tags) ? review.tags.filter((tag): tag is string => typeof tag === 'string') : [],
    })),
  } : undefined;
  const c: Company = {
    id: cj.company_id || j.company.toLowerCase().replace(/[^a-z0-9]/g, '-'),
    name: j.company,
    logo: cj.companyLogo,
    sector: profile?.industry || cj.companySector || 'Secteur non spécifié',
    size: cj.companySize || 'Taille non spécifiée',
    rating,
    about: htmlToPlainText(profile?.description) || cj.companyAbout,
    website: profile?.website || cj.companyWebsite,
    photoUrls: companyPhotos.length ? companyPhotos : undefined,
    reviews,
  } as Company;
  const apply = () => go(j.apply === 'external' ? `/offre/${id}/redirection` : `/postuler/${id}`);
  const save = () => toggleSaved(id);
  const share = () => shareJob(id, j.title);
  const follow = () => {
    if (!isSignedIn()) return requireAccount('profil');
    const next = store.toggleInList('followed', c.id, []);
    setFollowed(next);
    // Persiste réellement le suivi côté serveur (CompanyRelation). Le dé-suivi se gère depuis Favoris.
    if (next.includes(c.id)) {
      void backgroundSync(savedApi.followCompany({ name: c.name }), 'Suivi de l’entreprise');
    }
  };
  const doReport = async () => {
    reportJob(id, reason);
    try {
      await jobsApi.reportJob(id, reason);
    } catch {
      // offline/handled
    }
    setReported(true);
    setSheet(null);
    toast('Merci. Offre signalée : elle est retirée de vos recherches.', 'success');
  };
  const doHide = () => {
    const on = toggleHiddenCompany(c.id).includes(c.id);
    setHidden(on);
    setSheet(null);
    toast(
      on ? `${c.name} masquée. Ses offres n’apparaîtront plus dans vos recherches.` : `${c.name} de nouveau visible.`,
      'success',
    );
  };
  // Fourchette ("42k - 52k …") → 2 lignes ; sinon on affichera le libellé tel quel (ou « non indiqué »).
  const salaryStr = j.salary || '';
  const hasSalary = Boolean(salaryStr) && salaryStr !== 'Salaire non indiqué';
  const salary = hasSalary && salaryStr.includes(' - ') ? salaryStr.split(' - ') : null;
  // Header bar (.screen > header): px-3 on phones, aligned on a 1080 px column from 768 px.
  const headerPad = lg ? centred(width, 1280, 32) : md ? Math.max(20, (width - 1080) / 2) : 12;

  return (
    <View className="flex-1 bg-canvas" style={{ paddingTop: md ? 0 : insets.top }}>
      <View style={{ paddingHorizontal: headerPad - 12 }}>
        <TopBar
          title="Détail de l’offre"
          backTo="/accueil"
          crumbs={[['Accueil', '/accueil'], ['Offres', '/rechercher'], [j.short || j.title]]}
          right={
            <>
              <IconButton className="h-9 w-9" accessibilityLabel="Enregistrer" accessibilityState={{ selected: saved }} onPress={save}>
                <Bookmark filled={saved} color={saved ? colors.brand.strong : colors.ink} />
              </IconButton>
              <IconButton className="h-9 w-9" accessibilityLabel="Partager" onPress={share}>
                <Icon name="share" size={21} />
              </IconButton>
              <IconButton className="h-9 w-9" accessibilityLabel="Plus d’options" onPress={() => setSheet('menu')}>
                <Icon name="ellipsis" size={21} />
              </IconButton>
            </>
          }
        />
      </View>
      <ScrollView className="flex-1" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: md ? pad : 20, paddingTop: md ? 24 : 0, paddingBottom: 16 }}>
        <View className={lg ? 'flex-row items-start gap-8' : ''}>
          <View style={lg ? { flex: 1, minWidth: 0 } : undefined}>
            <View className="flex-row items-center gap-3 pt-1">
              <CompanyLogo company={c} size={56} rounded="rounded-[12px]" />
              <View>
                <Text className="font-display text-[17px] font-bold">{c.name}</Text>
                <Text className="text-[12.5px] text-muted">{c.sector}</Text>
                {c.rating !== null && <View className="flex-row items-center gap-1">
                  <Text className="text-[12.5px] text-muted">{c.rating.toFixed(1)}</Text>
                  <Icon name="star" size={14} strokeWidth={1.5} color={colors.brand.DEFAULT} fill={colors.brand.DEFAULT} />
                </View>}
              </View>
            </View>
            <Text accessibilityRole="header" className={cn('mt-3 font-display text-[21px] font-bold leading-[1.2]', lg && 'text-[28px]')}>
              {j.title}
            </Text>
            <View className="mt-3 flex-row">
              <Fact icon="map-pin" line1={j.city} line2={j.mode} className="flex-1 pr-2" />
              <Fact icon="briefcase-business" line1={j.schedule} line2={j.contract} className="shrink-0 border-l border-line px-2" />
              <Fact icon="coins" line1={salary ? `${salary[0]} -` : 'Salaire'} line2={salary ? salary[1] : hasSalary ? salaryStr : 'non indiqué'} muted={!hasSalary} className="flex-1 border-l border-line pl-2" />
            </View>
            <View accessibilityRole="tablist" className="mt-4 flex-row gap-1 rounded-full bg-field p-1">
              {TABS.map(([t, label]) => {
                const on = t === active;
                return (
                  <Pressable
                    key={t}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: on }}
                    onPress={() => show(t)}
                    className={cn('h-9 flex-1 items-center justify-center rounded-full', on && 'bg-white')}
                    style={on ? { boxShadow: shadows.card } : undefined}
                  >
                    <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} className={cn('text-[13.5px]', on ? 'font-bold' : 'text-muted')}>
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <View className="mt-4">
              {active === 'apercu' && <TabApercu j={j} onMatch={() => show('match')} />}
              {active === 'match' && <TabMatch j={j} onMatch={() => show('match')} />}
              {active === 'entreprise' && <TabEntreprise c={c} followed={followed.includes(c.id)} onFollow={follow} onOpenPhoto={setGallery} />}
              {active === 'entreprise' && profile && (
                <Link href={`${publicSiteOrigin()}/employeurs/${encodeURIComponent(profile.slug)}/` as Href} asChild>
                  <Button variant="ghost" accessibilityRole="link" className="mt-3 self-start">Voir la page publique de l’entreprise</Button>
                </Link>
              )}
              {active === 'avis' && (
                <TabAvis c={c} pending={Boolean(companySlug && !currentCompany)} unavailable={currentCompany?.reviews === null} />
              )}
            </View>
          </View>
          {lg && <SidePanel j={j} c={c} saved={saved} onApply={apply} onSave={save} />}
        </View>
      </ScrollView>
      {!lg && (
        // .bottom-cta: full-width buttons on phones; from 768 px a white bar, buttons at natural width (≥ 220 px) on the right
        // (the prototype's pt-3 still beats its 14 px padding on top: 12 above, 14 below).
        <View
          className={cn('flex-row border-t border-line bg-white', md ? 'items-center justify-end' : 'gap-2.5 px-5 pt-3')}
          style={md ? { gap: 12, paddingTop: 12, paddingBottom: 14, paddingHorizontal: pad } : { paddingBottom: Math.max(14, insets.bottom) }}
        >
          <Button variant="outline" className={cn('h-[50px]', md ? 'w-auto min-w-[220px]' : 'flex-1')} left={<Bookmark filled={saved} color={colors.ink} />} onPress={save}>
            {saved ? 'Enregistrée' : 'Enregistrer'}
          </Button>
          <Button className={cn('h-[50px]', md ? 'w-auto min-w-[220px]' : 'flex-[1.15]')} textClassName="text-[15px]" left={<Icon name="send" size={20} strokeWidth={2.2} />} onPress={apply}>
            Postuler
          </Button>
        </View>
      )}

      {sheet === 'menu' && (
        <Sheet title="Options" maxWidth={420} onClose={() => setSheet(null)}>
          <View className="mt-2">
            <Pressable
              accessibilityRole="button"
              disabled={reported}
              onPress={() => setSheet('report')}
              className={cn('h-12 flex-row items-center gap-3 rounded-[12px] px-3', reported && 'opacity-50')}
            >
              <Icon name="flag" size={20} strokeWidth={2} color={reported ? colors.muted : colors.danger.DEFAULT} />
              <Text className={cn('text-[14px]', !reported && 'text-danger')}>
                {reported ? 'Offre déjà signalée' : 'Signaler l’offre'}
              </Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={doHide} className="h-12 flex-row items-center gap-3 rounded-[12px] px-3">
              <Icon name={hidden ? 'eye' : 'eye-off'} size={20} strokeWidth={2} />
              <Text className="text-[14px]">{hidden ? `Afficher ${c.name} à nouveau` : `Masquer ${c.name}`}</Text>
            </Pressable>
          </View>
          <Text className="mt-1 px-3 text-[12px] leading-snug text-muted">
            Les offres masquées ou signalées n’apparaissent plus dans vos recherches. Vous gérez ces listes dans
            Paramètres.
          </Text>
        </Sheet>
      )}

      {sheet === 'report' && (
        <Sheet title="Signaler cette offre" maxWidth={460} onClose={() => setSheet(null)}>
          <Text className="mt-1 text-[12.5px] text-muted">
            Dites-nous ce qui ne va pas. Votre signalement est transmis à notre équipe de modération.
          </Text>
          <View className="mt-3 gap-1">
            {REPORT_REASONS.map((r) => (
              <Pressable
                key={r}
                accessibilityRole="button"
                accessibilityState={{ selected: reason === r }}
                onPress={() => setReason(r)}
                className="h-11 flex-row items-center gap-3 rounded-[12px] px-3"
              >
                <View className={cn('h-5 w-5 items-center justify-center rounded-full border-2', reason === r ? 'border-danger' : 'border-[#C9CED6]')}>
                  {reason === r ? <View className="h-2.5 w-2.5 rounded-full bg-danger" /> : null}
                </View>
                <Text className="text-[14px]">{r}</Text>
              </Pressable>
            ))}
          </View>
          <Button className="mt-4 bg-danger" textClassName="text-[#fff]" onPress={doReport}>
            Envoyer le signalement
          </Button>
        </Sheet>
      )}

      {gallery !== null && companyPhotos.length > 0 && (
        <PhotoGallery photos={companyPhotos} index={gallery} companyName={c.name} onClose={() => setGallery(null)} />
      )}
    </View>
  );
}

/** Visionneuse plein écran des photos réelles de l'entreprise (défilement horizontal paginé). */
function PhotoGallery({
  photos,
  index,
  companyName,
  onClose,
}: {
  photos: { url: string; caption?: string }[];
  index: number;
  companyName: string;
  onClose: () => void;
}) {
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [current, setCurrent] = useState(index);
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View className="flex-1 bg-black">
        <View className="flex-row items-center justify-between px-4" style={{ paddingTop: insets.top + 8, paddingBottom: 8 }}>
          <Text numberOfLines={1} className="flex-1 text-[15px] font-semibold text-[#fff]">
            {companyName} · {current + 1}/{photos.length}
          </Text>
          <IconButton accessibilityLabel="Fermer la galerie" onPress={onClose}>
            <Icon name="x" size={26} strokeWidth={2.2} color="#fff" />
          </IconButton>
        </View>
        <ScrollView
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          contentOffset={{ x: index * width, y: 0 }}
          onMomentumScrollEnd={(e) => setCurrent(Math.round(e.nativeEvent.contentOffset.x / width))}
          className="flex-1"
        >
          {photos.map((p) => (
            <View key={p.url} style={{ width, height: height * 0.7 }} className="items-center justify-center">
              <Image source={{ uri: p.url }} contentFit="contain" style={{ width, height: height * 0.7 }} accessibilityLabel={p.caption || `Photo de ${companyName}`} />
            </View>
          ))}
        </ScrollView>
        {photos[current]?.caption ? (
          <Text className="px-5 text-center text-[13px] text-[#E5E7EB]" style={{ paddingBottom: insets.bottom + 16 }}>
            {photos[current].caption}
          </Text>
        ) : (
          <View style={{ paddingBottom: insets.bottom + 16 }} />
        )}
      </View>
    </Modal>
  );
}
