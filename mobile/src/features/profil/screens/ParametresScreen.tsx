/**
 * Mockup #45 — Paramètres (prototype frontend/js/pages/p45-parametres.js · route /parametres, mockup
 * ecrana/DD27B9DA…): profile card, notifications (push / e-mail toggles, types), appearance (theme, language),
 * privacy (profile visibility, personal data), support links, sign-out. Reached from the ⚙ button of « Mon profil ».
 * Choices are kept on the device (store `settings`, same shape as the prototype).
 */
import { Image } from 'expo-image';
import { router, type Href } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import type { Company } from '@/shared/types';
import {
  hiddenCompanies,
  reportedJobs,
  toggleHiddenCompany,
  unreportJob,
} from '@/features/offres/moderation';
import { AppPage, ProfileAside, useAppColumns } from '@/shared/layout';
import { signOutTo } from '@/shared/session';
import { store } from '@/shared/storage';
import { applyTheme, type ThemePref } from '@/shared/theme/theme';
import { colors, shadows } from '@/shared/theme/tokens';
import { Breadcrumb, Button, CompanyLogo, Icon, IconButton, TabBar, Text, Toggle, cn, confirm, toast, useBreakpoint, type IconName } from '@/shared/ui';

import { profileApi } from '../api';
import { Sheet } from '../components/Sheet';
import { avatarSource, me } from '../profile';

type Settings = { push: boolean; email: boolean; theme: string; lang: string; visibility: string; types: Record<string, boolean> };
type SheetKind = 'types' | 'theme' | 'lang' | 'visibility' | 'data' | 'masques';

const DEFAULTS: Settings = {
  push: true,
  email: true,
  theme: 'light',
  lang: 'fr',
  visibility: 'recruiters',
  types: { matches: true, applications: true, messages: true, interviews: true, tips: false },
};
const THEMES: [string, string][] = [['light', 'Clair'], ['dark', 'Sombre'], ['system', 'Système']];
const LANGS: [string, string][] = [['fr', 'Français'], ['en', 'English']];
const VISIBILITY: [string, string, string][] = [
  ['recruiters', 'Recruteurs Kenno', 'Les entreprises vérifiées peuvent découvrir votre profil.'],
  ['applied', 'Entreprises où je postule', 'Seules les entreprises auxquelles vous envoyez une candidature le voient.'],
  ['hidden', 'Personne', 'Profil masqué : vous pouvez toujours postuler.'],
];
const TYPES: [string, string][] = [
  ['matches', 'Nouvelles offres qui matchent'],
  ['applications', 'Suivi de mes candidatures'],
  ['messages', 'Messages des recruteurs'],
  ['interviews', 'Rappels d’entretien'],
  ['tips', 'Conseils et actualités Kenno'],
];

const read = (): Settings => {
  const s = store.get<Partial<Settings>>('settings', {});
  return { ...DEFAULTS, ...s, types: { ...DEFAULTS.types, ...s.types } };
};
const labelOf = (list: [string, string, ...string[]][], id: string) => list.find((x) => x[0] === id)?.[1] ?? '';

function Row({ icon, title, sub, right, onPress, md }: { icon: IconName; title: string; sub: string; right?: ReactNode; onPress?: () => void; md: boolean }) {
  const body = (
    <>
      <Icon name={icon} size={md ? 22 : 20} strokeWidth={1.9} />
      <View className="min-w-0 flex-1">
        <Text className={cn('font-medium', md ? 'text-[14px]' : 'text-[12.5px]')}>{title}</Text>
        <Text className={cn('leading-snug text-muted', md ? 'text-[12px]' : 'text-[10.5px]')}>{sub}</Text>
      </View>
      {right}
    </>
  );
  const cls = cn('w-full flex-row items-center', md ? 'gap-3.5 px-3.5 py-3' : 'gap-3 px-3 py-2');
  return onPress ? (
    <Pressable accessibilityRole="button" onPress={onPress} className={cls}>
      {body}
    </Pressable>
  ) : (
    <View className={cls}>{body}</View>
  );
}

function Chevron({ value = '', md }: { value?: string; md: boolean }) {
  return (
    <View className="shrink-0 flex-row items-center gap-1.5">
      {value ? <Text className={cn('text-muted', md ? 'text-[13px]' : 'text-[11.5px]')}>{value}</Text> : null}
      <Icon name="chevron-right" size={md ? 20 : 16} color={colors.muted} />
    </View>
  );
}

function Group({ title, md, children }: { title: string; md: boolean; children: ReactNode[] }) {
  return (
    <>
      <Text accessibilityRole="header" className={cn('font-display font-bold', md ? 'mt-5 text-[17px]' : 'mt-3 text-[15px]')}>
        {title}
      </Text>
      <View className={cn('border border-line bg-white', md ? 'mt-2 rounded-[16px]' : 'mt-1.5 rounded-[12px]')} style={{ boxShadow: shadows.card }}>
        {children.map((c, k) => (
          <View key={k} className={k ? 'border-t border-line' : ''}>
            {c}
          </View>
        ))}
      </View>
    </>
  );
}

/** Radio with the browser's yellow accent (accent-[#FECE1D]). */
function Radio({ on }: { on: boolean }) {
  return (
    <View className={cn('mt-0.5 h-5 w-5 items-center justify-center rounded-full border-2', on ? 'border-brand' : 'border-[#767676]')}>
      {on && <View className="h-2.5 w-2.5 rounded-full bg-brand" />}
    </View>
  );
}

export function ParametresScreen() {
  const { md, bar } = useAppColumns('narrow');
  const { lg } = useBreakpoint();
  const [s, setS] = useState(read);
  const [sheet, setSheet] = useState<SheetKind | null>(null);
  const [tick, setTick] = useState(0); // re-render the « masqués » list after unhide / unreport
  const save = (patch: Partial<Settings>) => setS(store.set('settings', { ...read(), ...patch }));
  const p = me();
  const hidden = hiddenCompanies();
  const reports = reportedJobs();
  void tick;

  const choose = (name: 'theme' | 'lang' | 'visibility', value: string) => {
    save({ [name]: value });
    if (name === 'theme') applyTheme(value as ThemePref);
    setSheet(null);
    toast('Préférence enregistrée.', 'success');
  };
  const radios = (name: 'theme' | 'lang' | 'visibility', list: [string, string, string?][]) =>
    list.map(([id, label, sub]) => (
      <Pressable key={id} accessibilityRole="radio" accessibilityState={{ checked: s[name] === id }} onPress={() => choose(name, id)} className="flex-row items-start gap-3 rounded-[12px] px-3 py-2.5 active:bg-field">
        <Radio on={s[name] === id} />
        <View className="min-w-0 flex-1">
          <Text className="text-[14.5px] font-medium">{label}</Text>
          {sub ? <Text className="text-[12.5px] text-muted">{sub}</Text> : null}
        </View>
      </Pressable>
    ));
  const sheetRow = (icon: IconName, label: string, onPress: () => void, danger = false) => (
    <Pressable accessibilityRole="button" onPress={onPress} className={cn('h-12 flex-row items-center gap-3 rounded-[12px] px-3', danger ? 'active:bg-danger-soft' : 'active:bg-field')}>
      <Icon name={icon} size={20} color={danger ? colors.danger.DEFAULT : undefined} />
      <Text className={cn('text-[14.5px]', danger && 'text-danger')}>{label}</Text>
    </Pressable>
  );

  const sheets: Record<SheetKind, [string, ReactNode]> = {
    types: [
      'Types de notifications',
      TYPES.map(([id, label], k) => (
        <View key={id} className={cn('flex-row items-center justify-between gap-3 py-3', k > 0 && 'border-t border-line')}>
          <Text className="text-[14.5px]">{label}</Text>
          <Toggle on={s.types[id]} label={label} onChange={(on) => save({ types: { ...s.types, [id]: on } })} />
        </View>
      )),
    ],
    theme: [
      'Thème',
      <>
        {radios('theme', THEMES)}
        <Text className="mt-2 px-3 text-[12px] text-muted">« Système » suit le réglage clair / sombre de votre appareil.</Text>
      </>,
    ],
    lang: [
      'Langue',
      <>
        {radios('lang', LANGS)}
        <Text className="mt-2 px-3 text-[12px] text-muted">La démo est en français ; l’anglais arrivera avec la version finale.</Text>
      </>,
    ],
    visibility: ['Visibilité du profil', radios('visibility', VISIBILITY)],
    masques: [
      'Offres et entreprises masquées',
      !hidden.length && !reports.length ? (
        <Text className="text-[13px] leading-snug text-muted">
          Rien de masqué. Depuis une offre, le menu « … » permet de signaler l’offre ou de masquer une entreprise.
        </Text>
      ) : (
        <>
          {hidden.length ? (
            <>
              <Text className="text-[12px] font-semibold uppercase tracking-wide text-muted">Entreprises masquées</Text>
              <View className="mb-3 mt-1.5 rounded-[12px] border border-line">
                {hidden.map((cid, k) => {
                  // `hiddenCompanies` stocke le NOM de l'entreprise (cf. visibleJobs) ; CompanyLogo rend les initiales.
                  return (
                    <View key={cid} className={cn('flex-row items-center gap-3 px-3 py-2.5', k > 0 && 'border-t border-line')}>
                      <CompanyLogo company={{ name: cid } as Company} size={36} />
                      <Text numberOfLines={1} className="min-w-0 flex-1 text-[13.5px] font-medium">
                        {cid}
                      </Text>
                      <Button
                        variant="ghost"
                        className="h-8 px-3"
                        textClassName="text-[12px]"
                        onPress={() => {
                          toggleHiddenCompany(cid);
                          setTick((t) => t + 1);
                          toast('Entreprise de nouveau visible.', 'success');
                        }}
                      >
                        Afficher
                      </Button>
                    </View>
                  );
                })}
              </View>
            </>
          ) : null}
          {reports.length ? (
            <>
              <Text className="text-[12px] font-semibold uppercase tracking-wide text-muted">Offres signalées</Text>
              <View className="mt-1.5 rounded-[12px] border border-line">
                {reports.map((r, k) => {
                  return (
                    <View key={r.id} className={cn('flex-row items-center gap-3 px-3 py-2.5', k > 0 && 'border-t border-line')}>
                      <View className="min-w-0 flex-1">
                        <Text numberOfLines={1} className="text-[13.5px] font-medium">
                          {r.reason}
                        </Text>
                        <Text numberOfLines={1} className="text-[11.5px] text-muted">
                          Signalée le {r.date}
                        </Text>
                      </View>
                      <Button
                        variant="ghost"
                        className="h-8 px-3"
                        textClassName="text-[12px]"
                        onPress={() => {
                          unreportJob(r.id);
                          setTick((t) => t + 1);
                          toast('Signalement annulé : l’offre réapparaît dans vos recherches.', 'success');
                        }}
                      >
                        Annuler
                      </Button>
                    </View>
                  );
                })}
              </View>
            </>
          ) : null}
        </>
      ),
    ],
    data: [
      'Données personnelles',
      <>
        <Text className="text-[13px] leading-snug text-muted">Vous gardez la main sur vos données (RGPD) : accès, rectification, export et suppression.</Text>
        <View className="mt-3 gap-1">
          {sheetRow('download', 'Exporter mes données', async () => {
            try {
              const res = await profileApi.requestDataExport();
              toast(res?.detail || 'Export en préparation : le lien de téléchargement arrivera par e-mail.', 'success');
            } catch {
              toast('Impossible de lancer l’export. Réessayez.', 'error');
            }
          })}
          {sheetRow('shield-check', 'Politique de confidentialité', () => {
            setSheet(null);
            router.push('/confidentialite' as Href);
          })}
          {sheetRow(
            'trash-2',
            'Demander la suppression de mon compte',
            () => {
              setSheet(null);
              router.push('/contact/donnees' as Href);
            },
            true,
          )}
        </View>
      </>,
    ],
  };

  const logout = async () => {
    const ok = await confirm({ icon: 'log-out', badge: null, title: 'Se déconnecter ?', message: 'Les données de la démo restent sur cet appareil.', cancelLabel: 'Annuler', confirmLabel: 'Se déconnecter' });
    if (ok) signOutTo('/connexion');
  };

  return (
    <AppPage
      width="narrow"
      aside={<ProfileAside />}
      header={
        lg ? (
          // Desktop site: breadcrumb, then the title (no back arrow), on the 1280 px column.
          <View style={{ paddingHorizontal: bar + 12 }}>
            <Breadcrumb crumbs={[['Accueil', '/accueil'], ['Mon profil', '/profil'], ['Paramètres']]} />
            <Text accessibilityRole="header" className="pb-3 font-display text-[28px] font-bold">
              Paramètres
            </Text>
          </View>
        ) : (
        // .is-narrow > header: max(12px, (100% - 800px) / 2) around the 12 px of the row.
        <View className="h-14 flex-row items-center gap-2 px-3" style={md ? { marginHorizontal: bar } : undefined}>
          <IconButton accessibilityLabel="Retour" onPress={() => (router.canGoBack() ? router.back() : router.replace('/profil' as Href))}>
            <Icon name="arrow-left" size={24} strokeWidth={2.2} />
          </IconButton>
          <Text accessibilityRole="header" className={cn('font-display font-bold', md ? 'text-[22px]' : 'text-[20px]')}>
            Paramètres
          </Text>
        </View>
        )
      }
      tabBar={<TabBar active="profil" />}
      pb={24}
    >
      <Pressable accessibilityRole="button" onPress={() => router.push('/profil' as Href)} className={cn('w-full flex-row items-center gap-4 bg-field', md ? 'rounded-[18px] p-3' : 'rounded-[14px] p-2.5')}>
        <Image source={avatarSource()} contentFit="cover" className="shrink-0 rounded-full" style={{ width: md ? 60 : 56, height: md ? 60 : 56 }} />
        <View className="min-w-0 flex-1">
          <Text className={cn('font-display font-bold', md ? 'text-[19px]' : 'text-[16px]')}>{p.firstName}</Text>
          <Text numberOfLines={1} className={cn('text-muted', md ? 'text-[13px]' : 'text-[11.5px]')}>
            {p.email}
          </Text>
          <View className="mt-0.5 flex-row items-center gap-1">
            <Text className={cn('text-muted', md ? 'text-[12.5px]' : 'text-[11px]')}>Voir mon profil</Text>
            <Icon name="chevron-right" size={14} strokeWidth={2.2} color={colors.muted} />
          </View>
        </View>
        <Icon name="chevron-right" size={20} color={colors.muted} />
      </Pressable>
      <Group title="Notifications" md={md}>
        {[
          <Row key="p" md={md} icon="bell" title="Notifications push" sub="Recevoir des alertes sur votre téléphone" right={<Toggle on={s.push} label="Notifications push" onChange={(on) => save({ push: on })} />} />,
          <Row key="e" md={md} icon="mail" title="Notifications par email" sub="Recevoir des notifications par email" right={<Toggle on={s.email} label="Notifications par email" onChange={(on) => save({ email: on })} />} />,
          <Row key="t" md={md} icon="sliders-horizontal" title="Gérer mes notifications" sub="Choisir les types de notifications" right={<Chevron md={md} />} onPress={() => setSheet('types')} />,
        ]}
      </Group>
      <Group title="Apparence" md={md}>
        {[
          <Row key="t" md={md} icon="moon" title="Thème" sub="Clair, sombre ou système" right={<Chevron md={md} value={labelOf(THEMES, s.theme)} />} onPress={() => setSheet('theme')} />,
          <Row key="l" md={md} icon="globe" title="Langue" sub="Choisir la langue de l’application" right={<Chevron md={md} value={labelOf(LANGS, s.lang)} />} onPress={() => setSheet('lang')} />,
        ]}
      </Group>
      <Group title="Confidentialité" md={md}>
        {[
          <Row key="v" md={md} icon="eye" title="Visibilité du profil" sub="Contrôler qui peut voir votre profil" right={<Chevron md={md} />} onPress={() => setSheet('visibility')} />,
          <Row key="d" md={md} icon="shield-check" title="Données personnelles" sub="Gérer vos données et préférences de confidentialité" right={<Chevron md={md} />} onPress={() => setSheet('data')} />,
          <Row
            key="m"
            md={md}
            icon="eye-off"
            title="Offres et entreprises masquées"
            sub="Gérer ce que vous avez masqué ou signalé"
            right={<Chevron md={md} value={`${hidden.length + reports.length || ''}`} />}
            onPress={() => setSheet('masques')}
          />,
        ]}
      </Group>
      <Group title="Support" md={md}>
        {[
          <Row key="h" md={md} icon="circle-help" title="Centre d’aide" sub="FAQ, guides et assistance" right={<Chevron md={md} />} onPress={() => router.push('/faq' as Href)} />,
          <Row key="c" md={md} icon="message-square-text" title="Nous contacter" sub="Une question ? Notre équipe est là pour vous." right={<Chevron md={md} />} onPress={() => router.push('/contact' as Href)} />,
          <Row key="t" md={md} icon="file-text" title="Conditions d’utilisation" sub="Lire nos conditions d’utilisation" right={<Chevron md={md} />} onPress={() => router.push('/conditions' as Href)} />,
        ]}
      </Group>
      <Pressable
        accessibilityRole="button"
        onPress={logout}
        className={cn('w-full flex-row items-center justify-center gap-2.5 bg-danger-soft', md ? 'mt-5 h-12 rounded-[14px]' : 'mt-3 h-11 rounded-[12px]')}
      >
        <Icon name="log-out" size={20} color={colors.danger.DEFAULT} />
        <Text className={cn('font-medium text-danger', md ? 'text-[14.5px]' : 'text-[13.5px]')}>Se déconnecter</Text>
      </Pressable>
      {sheet && (
        <Sheet title={sheets[sheet][0]} onClose={() => setSheet(null)} maxWidth={440}>
          <View className="mt-3">{sheets[sheet][1]}</View>
        </Sheet>
      )}
    </AppPage>
  );
}
