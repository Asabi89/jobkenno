/**
 * Mockup #25 — Mon profil : carte profil, complétude, tuiles « Mes informations », autres options (prototype p25-profil.js).
 * Desktop (≥ 1024 px, 24/10/2026): identity card + completeness + what is left to fill in, in a column on the left
 * (kept in view on the web); on the right the tiles show their content (CV, skills, latest experience, preferences)
 * and the other options become cards on 2 columns.
 */
import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { CompteScreen } from '@/features/compte/screens/CompteScreen';
import { AppPage, useAppColumns } from '@/shared/layout';
import { signOutTo, useSession, useSignedIn } from '@/shared/session';
import { colors, shadows } from '@/shared/theme/tokens';
import {
  Button,
  Grid,
  Icon,
  IconButton,
  TabBar,
  Text,
  cn,
  confirm,
  typo,
  useBreakpoint,
  type IconName,
} from '@/shared/ui';

import { ProfileAvatar } from '../components/ProfileAvatar';
import { getNextIncompleteStep, getProfileSteps, me } from '../profile';
import { profileApi } from '../api';
import { skillsOf } from './CompetencesScreen';
import { list as experiences } from './ExperiencesScreen';
import { list as studies } from './FormationScreen';
import { cvList } from './MonCvScreen';
import { careerPrefs } from './PreferencesCarriereScreen';
import { store } from '@/shared/storage';
import { useCountries } from '@/shared/api/countries';

/** Desktop preview of a tile's content. */
function Preview({ to, p }: { to: string; p: ReturnType<typeof me> }) {
  const strong = (t: string) => (
    <Text numberOfLines={1} className="text-[12.5px] font-medium">
      {t}
    </Text>
  );
  const line = (t: string) => (
    <Text numberOfLines={1} className="text-[12.5px] text-muted">
      {t}
    </Text>
  );
  if (to === '/profil/informations')
    return (
      <>
        {p.phone ? line(p.phone) : null}
        {line(`${p.city}, ${p.country}`)}
      </>
    );
  if (to === '/profil/cv') {
    const all = cvList();
    const storedMainId = store.get<string>('mainCv', '');
    const cleanMainId = storedMainId === 'cv1' || storedMainId === 'cv2' || storedMainId === 'cv3' ? '' : storedMainId;
    const main = all.find((c) => c.id === cleanMainId) ?? all[0];
    return main ? (
      <>
        {strong(main.name)}
        {line(`Mis à jour le ${main.date} · ${all.length} CV`)}
      </>
    ) : (
      line('Aucun CV importé')
    );
  }
  if (to === '/profil/formation') {
    const f = studies()[0];
    return f ? (
      <>
        {strong(f.degree)}
        {line(`${f.school} · ${f.level}`)}
      </>
    ) : (
      line('Aucune formation')
    );
  }
  if (to === '/profil/experiences') {
    const e = experiences()[0];
    return e ? (
      <>
        {strong(e.title)}
        {line(`${e.company} · ${e.type}`)}
      </>
    ) : (
      line('Aucune expérience')
    );
  }
  if (to === '/profil/competences') {
    return (
      <View className="mt-1 flex-row flex-wrap gap-1">
        {skillsOf('tech')
          .slice(0, 5)
          .map(([n]) => (
            <View key={n} className="rounded-full bg-field px-2 py-0.5">
              <Text className="text-[11.5px]">{n}</Text>
            </View>
          ))}
      </View>
    );
  }
  if (to === '/profil/preferences') {
    const c = careerPrefs();
    return (
      <>
        {strong(c.roles.slice(0, 2).join(', '))}
        {line(`${c.city} · ${c.radius} km`)}
      </>
    );
  }
  return line('À ajouter');
}

const go = (href: Href | string) => router.push(href as Href);

const TILES: [IconName, string, string, string][] = [
  ['user-round', 'Informations\npersonnelles', 'Nom, contact, etc.', '/profil/informations'],
  ['file-text', 'Mon CV', '1 CV enregistré', '/profil/cv'],
  ['graduation-cap', 'Formation', 'Études et diplômes', '/profil/formation'],
  ['briefcase-business', 'Expériences', 'Stages, emplois, projets', '/profil/experiences'],
  ['layers', 'Compétences', 'Techniques et soft skills', '/profil/competences'],
  ['target', 'Préférences\nde carrière', 'Métiers, lieu, contrat', '/profil/preferences'],
];
const OPTIONS: [IconName, string, string, string][] = [
  ['bookmark', 'Mes lettres de motivation', 'Vos modèles et lettres', '/profil/lettres'],
  ['heart', 'Mes favoris', 'Offres, entreprises et recherches', '/favoris'],
  ['bell', 'Notifications', 'Vos alertes emploi', '/alertes'],
  ['plug', 'Comptes connectés', 'Gmail, Outlook, LinkedIn…', '/outils'],
];

/** Desktop (≥ 1024 px): identity column on the left, rich tiles and option cards on the right. */
function ProfilDesktop({ logout }: { logout: () => void }) {
  const p = me();
  const todo = (label: string, onPress: () => void) => (
    <Pressable accessibilityRole="button" onPress={onPress} className="flex-row items-center gap-2">
      <Icon name="circle-plus" size={16} strokeWidth={2.2} color={colors.brand.strong} />
      <Text className="text-[12.5px]">{label}</Text>
    </Pressable>
  );
  return (
    <View className="mt-4 flex-row items-start gap-6">
      <View
        className="w-[320px]"
        style={Platform.OS === 'web' ? ({ position: 'sticky', top: 24 } as object) : undefined}
      >
        <View className="items-center gap-4 rounded-[18px] border border-line bg-white p-5">
          <ProfileAvatar size={104} />
          <View className="w-full items-center">
            <Text className="font-display text-[21px] font-bold">
              {p.firstName} {p.lastName}
            </Text>
            <Text numberOfLines={1} className="text-[13px] text-muted">
              {p.email}
            </Text>
            <View className="mt-0.5 flex-row items-center gap-1">
              <Icon name="map-pin" size={14} color={colors.muted} />
              <Text className="text-[12.5px] text-muted">
                {p.city}, {p.country}
              </Text>
            </View>
          </View>
          <Button
            variant="ghost"
            className="h-9 w-full bg-field px-3"
            textClassName="text-[12.5px]"
            left={<Icon name="pencil" size={16} strokeWidth={2.2} />}
            onPress={() => go('/profil/informations')}
          >
            Modifier
          </Button>
        </View>
        {p.completion < 100 ? (
          <View className="mt-3 rounded-[18px] bg-brand-softer p-4">
            <View className="flex-row items-center justify-between">
              <Text className="text-[14px] font-bold">Complétude du profil</Text>
              <Text className="font-display text-[16px] font-bold">{p.completion}%</Text>
            </View>
            <View className="mt-2 h-2 overflow-hidden rounded-full bg-white">
              <View className="h-full rounded-full bg-brand" style={{ width: `${p.completion}%` }} />
            </View>
            <Text className="mt-2 text-[12px] leading-snug text-muted">
              Complétez votre profil : plus il est rempli, plus les offres sont pertinentes.
            </Text>
            <View className="mt-3 gap-1.5 border-t border-brand/30 pt-3">
              <Text className="text-[12.5px] font-semibold">Pour atteindre 100 % :</Text>
              {getProfileSteps()
                .filter((s) => !s.done)
                .slice(0, 3)
                .map((s) => todo(s.actionText, () => go(s.route)))}
            </View>
          </View>
        ) : null}
      </View>

      <View className="min-w-0 flex-1">
        <Text accessibilityRole="header" className="font-display text-[18px] font-bold">
          Mes informations
        </Text>
        <Grid
          className="mt-3"
          items={TILES}
          cols={3}
          gap={12}
          render={([ic, t, s, to]) => (
            <Pressable
              accessibilityRole="button"
              onPress={() => go(to)}
              className="flex-1 rounded-[14px] border border-line bg-white p-4"
            >
              <View className="w-full flex-row items-start justify-between">
                <View className="h-10 w-10 items-center justify-center rounded-full bg-field">
                  <Icon name={ic} size={20} />
                </View>
                <Icon name="chevron-right" size={16} color={colors.muted} />
              </View>
              <Text className="mt-3 text-[15px] font-bold leading-tight">{t.replace('\n', ' ')}</Text>
              <Text className="mt-0.5 text-[12px] leading-tight text-muted">{s}</Text>
              <View className="mt-3 border-t border-line pt-3">
                <Preview to={to} p={p} />
              </View>
            </Pressable>
          )}
        />
        <Text accessibilityRole="header" className="mt-6 font-display text-[18px] font-bold">
          Autres options
        </Text>
        <Grid
          className="mt-3"
          items={[...OPTIONS, ['log-out', 'Se déconnecter', '', ''] as [IconName, string, string, string]]}
          cols={2}
          gap={12}
          render={([ic, t, s, to]) => (
            <Pressable
              accessibilityRole="button"
              onPress={() => (to ? go(to) : logout())}
              className="flex-1 flex-row items-center gap-3.5 rounded-[16px] border border-line bg-white px-4 py-3.5"
            >
              <Icon name={ic} size={20} color={to ? undefined : colors.danger.DEFAULT} />
              <View className="min-w-0 flex-1">
                <Text className={cn('text-[13.5px] font-semibold', !to && 'text-danger')}>{t}</Text>
                {s ? <Text className="text-[11.5px] text-muted">{s}</Text> : null}
              </View>
              {to ? <Icon name="chevron-right" size={20} color={colors.muted} /> : null}
            </Pressable>
          )}
        />
      </View>
    </View>
  );
}

export function ProfilScreen() {
  const signedIn = useSignedIn();
  const session = useSession();
  const { md } = useAppColumns('medium');
  const { lg } = useBreakpoint();
  const [profile, setP] = useState(() => me());
  const { data: countries } = useCountries();
  const p = { ...profile, country: countries?.find((country) => country.code === profile.country)?.label ?? profile.country };
  const pad = md ? '' : 'px-5';

  // Re-read the stored profile when the session changes, during render rather than in an extra effect pass.
  const [seenSession, setSeenSession] = useState({ signedIn, data: session.data });
  if (seenSession.signedIn !== signedIn || seenSession.data !== session.data) {
    setSeenSession({ signedIn, data: session.data });
    if (signedIn) setP(me());
  }

  useEffect(() => {
    if (!signedIn) return;
    let active = true;
    profileApi
      .syncAllProfileToStore()
      .then(() => {
        if (active) setP(me());
      })
      .catch((err) => {
        console.log('[ProfilScreen] Offline or guest, using local profile:', err?.message);
      });
    return () => {
      active = false;
    };
  }, [signedIn]);

  if (!signedIn) {
    return <CompteScreen reason="profil" />;
  }

  const logout = async () => {
    const ok = await confirm({
      icon: 'log-out',
      badge: null,
      title: 'Se déconnecter ?',
      message: 'Les données de la démo restent sur cet appareil.',
      cancelLabel: 'Annuler',
      confirmLabel: 'Se déconnecter',
    });
    if (!ok) return;
    signOutTo('/connexion');
  };

  return (
    <AppPage width="medium" tabBar={<TabBar active="profil" />} phonePad={0} pb={20}>
      <View className={cn('flex-row items-start justify-between pt-4', pad)}>
        <View className="min-w-0 flex-1">
          <Text accessibilityRole="header" className={`${typo.page} text-[27px]`}>
            Mon profil
          </Text>
          <Text className="mt-1 text-[13.5px] leading-snug text-muted">
            {'Gérez vos infos et peaufinez votre profil\npour attirer les meilleures offres.'}
          </Text>
        </View>
        <IconButton soft accessibilityLabel="Paramètres" onPress={() => router.push('/parametres' as Href)}>
          <Icon name="settings" size={20} />
        </IconButton>
      </View>

      {lg ? (
        <ProfilDesktop logout={logout} />
      ) : (
        <>
          <View className={md ? '' : 'mx-5'}>
            <View className="mt-4 flex-row items-center gap-4 rounded-[18px] border border-line bg-white p-3.5">
              <ProfileAvatar size={78} />
              <View className="min-w-0 flex-1">
                <Text className="font-display text-[18px] font-bold">{p.firstName}</Text>
                <Text numberOfLines={1} className="text-[13px] text-muted">
                  {p.email}
                </Text>
                <View className="mt-0.5 flex-row items-center gap-1">
                  <Icon name="map-pin" size={14} color={colors.muted} />
                  <Text className="text-[12.5px] text-muted">
                    {p.city}, {p.country}
                  </Text>
                </View>
              </View>
              <Button
                variant="ghost"
                className="h-9 shrink-0 bg-field px-3"
                textClassName="text-[12.5px]"
                left={<Icon name="pencil" size={16} strokeWidth={2.2} />}
                onPress={() => go('/profil/informations')}
              >
                Modifier
              </Button>
            </View>

            {p.completion < 100 ? (
              <View className="mt-3 rounded-[18px] bg-brand-softer p-4">
                <View className="flex-row items-center justify-between">
                  <Text className="text-[14px] font-bold">Complétude du profil</Text>
                  <Text className="font-display text-[16px] font-bold">{p.completion}%</Text>
                </View>
                <View className="mt-2 flex-row items-center gap-3">
                  <View className="min-w-0 flex-1">
                    <View className="h-2 overflow-hidden rounded-full bg-white">
                      <View className="h-full rounded-full bg-brand" style={{ width: `${p.completion}%` }} />
                    </View>
                    <Text className="mt-2 text-[12px] leading-snug text-muted">
                      Complétez votre profil : plus il est rempli, plus les offres sont pertinentes.
                    </Text>
                  </View>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Compléter le profil"
                    onPress={() => {
                      const next = getNextIncompleteStep();
                      go(next ? next.route : ('/profil/informations' as Href));
                    }}
                    className="h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white"
                    style={{ boxShadow: shadows.card }}
                  >
                    <Icon name="chevron-right" size={20} strokeWidth={2.4} />
                  </Pressable>
                </View>
              </View>
            ) : null}
          </View>

          <Text accessibilityRole="header" className={cn('mt-5 font-display text-[18px] font-bold', pad)}>
            Mes informations
          </Text>
          <Grid
            className={cn('mt-3', pad)}
            items={TILES}
            cols={3}
            gap={8}
            render={([ic, t, s, to]) => (
              <Pressable
                accessibilityRole="button"
                onPress={() => go(to)}
                className="min-h-[104px] flex-1 rounded-[14px] border border-line bg-white p-2.5"
              >
                <View className="w-full flex-row items-start justify-between">
                  <View className="h-8 w-8 items-center justify-center rounded-full bg-field">
                    <Icon name={ic} size={16} />
                  </View>
                  <Icon name="chevron-right" size={16} color={colors.muted} />
                </View>
                <Text className="mt-2 text-[12px] font-bold leading-tight">{t}</Text>
                <Text className="mt-0.5 text-[10.5px] leading-tight text-muted">{s}</Text>
              </Pressable>
            )}
          />

          <Text accessibilityRole="header" className={cn('mt-5 font-display text-[18px] font-bold', pad)}>
            Autres options
          </Text>
          <View className={cn('mt-3 rounded-[16px] border border-line bg-white', md ? '' : 'mx-5')}>
            {OPTIONS.map(([ic, t, s, to], i) => (
              <Pressable
                key={to}
                accessibilityRole="button"
                onPress={() => go(to)}
                className={cn('w-full flex-row items-center gap-3.5 px-4 py-3', i > 0 && 'border-t border-line')}
              >
                <Icon name={ic} size={20} />
                <View className="min-w-0 flex-1">
                  <Text className="text-[13.5px] font-semibold">{t}</Text>
                  <Text className="text-[11.5px] text-muted">{s}</Text>
                </View>
                <Icon name="chevron-right" size={20} color={colors.muted} />
              </Pressable>
            ))}
            <Pressable
              accessibilityRole="button"
              onPress={logout}
              className="w-full flex-row items-center gap-3.5 border-t border-line px-4 py-3"
            >
              <Icon name="log-out" size={20} color={colors.danger.DEFAULT} />
              <Text className="text-[13.5px] font-semibold text-danger">Se déconnecter</Text>
            </Pressable>
          </View>
        </>
      )}
    </AppPage>
  );
}
