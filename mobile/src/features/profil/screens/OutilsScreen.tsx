/**
 * Mockup #39 — « Connectez vos outils » (prototype p39-outils.js). Route /outils/:step?
 * Steps: intro → comptes → gmail → connecte → connectes. Google's account chooser (4th mini-screen of the mockup)
 * is deliberately not reproduced: a real integration opens Google's own OAuth page. Connections are simulated.
 */
import { router, type Href } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { AppPage, ctaButton, ProfileAside, useAppColumns } from '@/shared/layout';
import { store } from '@/shared/storage';
import { colors } from '@/shared/theme/tokens';
import { Button, cn, confirm, Icon, type IconName, Text, toast, TopBar, useBreakpoint } from '@/shared/ui';

type Service = 'gmail' | 'outlook' | 'calendar' | 'notion' | 'linkedin';
export type OutilsStep = 'intro' | 'comptes' | 'gmail' | 'connecte' | 'connectes';

/** Service marks (48×48 viewBox), same drawings as the prototype. */
const LOGOS: Record<Service | 'google', string> = {
  gmail: `<path fill="#4285F4" d="M7 40h7V23L4 16v21c0 1.7 1.3 3 3 3z"/><path fill="#34A853" d="M34 40h7c1.7 0 3-1.3 3-3V16l-10 7z"/><path fill="#FBBC04" d="M34 12v11l10-7v-3.5c0-3.7-4.2-5.8-7.2-3.6z"/><path fill="#EA4335" d="M14 23V12l10 7.5L34 12v11l-10 7.5z"/><path fill="#C5221F" d="M4 12.5V16l10 7V12l-2.8-2.1C8.2 7.7 4 9.8 4 12.5z"/>`,
  outlook: `<rect x="15" y="8" width="28" height="32" rx="3" fill="#0F78D4"/><path fill="#28A8EA" d="M15 11a3 3 0 0 1 3-3h22a3 3 0 0 1 3 3v9H15z"/><path fill="#50D9FF" d="M29 8h11a3 3 0 0 1 3 3v9H29z" opacity=".6"/><rect x="5" y="14" width="21" height="21" rx="3" fill="#0364B8"/><ellipse cx="15.5" cy="24.5" rx="4.6" ry="5.6" fill="none" stroke="#fff" stroke-width="2.8"/>`,
  calendar: `<rect x="6" y="6" width="36" height="36" rx="4" fill="#fff"/><path fill="#4285F4" d="M10 6h26v6H6v-2a4 4 0 0 1 4-4z"/><path fill="#1967D2" d="M36 6h2a4 4 0 0 1 4 4v2h-6z"/><rect x="6" y="12" width="6" height="24" fill="#4285F4"/><rect x="36" y="12" width="6" height="24" fill="#FBBC04"/><rect x="12" y="36" width="24" height="6" fill="#34A853"/><path fill="#188038" d="M6 36h6v6h-2a4 4 0 0 1-4-4z"/><path fill="#EA4335" d="M36 36h6l-6 6z"/><text x="24" y="30" text-anchor="middle" font-family="Arial,sans-serif" font-size="14" font-weight="700" fill="#4285F4">31</text>`,
  notion: `<rect x="8" y="6.5" width="32" height="35" rx="5" fill="#fff" stroke="#111" stroke-width="3"/><text x="24" y="33" text-anchor="middle" font-family="Georgia,'Times New Roman',serif" font-size="23" font-weight="700" fill="#111">N</text>`,
  linkedin: `<rect x="5" y="5" width="38" height="38" rx="6" fill="#0A66C2"/><rect x="12.5" y="19.5" width="5.2" height="16" fill="#fff"/><circle cx="15.1" cy="13.9" r="3.1" fill="#fff"/><path fill="#fff" d="M22.2 19.5h5v2.3c.9-1.6 2.8-2.7 5.2-2.7 4.3 0 5.6 2.7 5.6 6.6v9.8h-5.2v-8.6c0-2-.5-3.4-2.4-3.4-2.1 0-3 1.5-3 3.6v8.4h-5.2z"/>`,
  google: `<path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/><path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>`,
};

const SERVICES: { id: Service; name: string; sub: string }[] = [
  { id: 'gmail', name: 'Gmail', sub: 'Lire vos e-mails et détecter les réponses des recruteurs' },
  { id: 'outlook', name: 'Outlook', sub: 'Pour vos e-mails professionnels' },
  { id: 'calendar', name: 'Google Agenda', sub: 'Ajouter automatiquement vos entretiens' },
  { id: 'notion', name: 'Notion', sub: 'Importer vos notes et documents' },
  { id: 'linkedin', name: 'LinkedIn', sub: 'Synchroniser votre profil et vos expériences' },
];

const picked = () => store.get<Service[]>('toolsPicked', []);
const connected = () => store.get<Service[]>('toolsConnected', []);
const go = (href: string, replace = false) => (replace ? router.replace(href as Href) : router.push(href as Href));
const card = '0 2px 10px rgba(17,17,17,.04)';

function ServiceLogo({ id, size = 36 }: { id: Service | 'google'; size?: number }) {
  return (
    <SvgXml
      xml={`<svg viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg">${LOGOS[id]}</svg>`}
      width={size}
      height={size}
    />
  );
}

/** White rounded tile holding a logo (intro illustration, Gmail screens). */
function LogoTile({
  id,
  box = 64,
  size = 38,
  rotate = 0,
}: {
  id: Service;
  box?: number;
  size?: number;
  rotate?: number;
}) {
  return (
    <View
      className="items-center justify-center rounded-[18px] bg-white"
      style={{
        width: box,
        height: box,
        boxShadow: '0 8px 24px rgba(17,17,17,.10)',
        transform: [{ rotate: `${rotate}deg` }],
      }}
    >
      <ServiceLogo id={id} size={size} />
    </View>
  );
}

function SoftIcon({ icon, box = 44, size = 20 }: { icon: IconName; box?: number; size?: number }) {
  return (
    <View
      className="shrink-0 items-center justify-center rounded-full bg-[#FFF1BF]"
      style={{ width: box, height: box }}
    >
      <Icon name={icon} size={size} strokeWidth={2} />
    </View>
  );
}

function GreenCheck({ box = 20, size = 12 }: { box?: number; size?: number }) {
  return (
    <View className="shrink-0 items-center justify-center rounded-full bg-success" style={{ width: box, height: box }}>
      <Icon name="check" size={size} strokeWidth={3.4} color="#fff" />
    </View>
  );
}

const Chevron = () => <Icon name="chevron-right" size={20} strokeWidth={2} color={colors.faint} />;
const Arrow = () => <Icon name="arrow-right" size={20} strokeWidth={2.4} />;

/** Shell of a step: header bar, scrolling content, .bottom-cta. */
function Step({
  header,
  bottom,
  children,
  px = 24,
}: {
  header: ReactNode;
  bottom: ReactNode;
  children: ReactNode;
  px?: number;
}) {
  const { bar } = useAppColumns('narrow');
  return (
    <AppPage
      aside={<ProfileAside />}
      width="narrow"
      phonePad={px}
      header={<View style={{ paddingHorizontal: bar }}>{header}</View>}
      bottom={bottom}
    >
      {children}
    </AppPage>
  );
}

/** Blob + floating logos of the intro (300 × 230). */
function IntroArt({ desk = false }: { desk?: boolean }) {
  const blob = (style: object) => <View className="absolute rounded-full bg-[#FFF4CC]" style={style} />;
  const dot = (style: object) => <View className="absolute h-1.5 w-1.5 rounded-full bg-brand" style={style} />;
  return (
    <View
      aria-hidden
      className={cn('relative h-[230px] w-[300px]', desk ? 'shrink-0' : 'mt-1 self-center')}
      style={desk ? { transform: [{ scale: 1.1 }] } : undefined}
    >
      {blob({ left: 18, top: 46, width: 130, height: 130 })}
      {blob({ right: 10, top: 2, width: 120, height: 120 })}
      {blob({ bottom: 6, right: 34, width: 110, height: 110, opacity: 0.8 })}
      {dot({ left: 58, top: 18 })}
      {dot({ right: 92, top: 6 })}
      <View className="absolute" style={{ left: 46, top: 30 }}>
        <LogoTile id="gmail" box={70} size={42} rotate={-6} />
      </View>
      <View className="absolute" style={{ right: 34, top: 12 }}>
        <LogoTile id="notion" box={70} size={42} rotate={6} />
      </View>
      <View className="absolute" style={{ bottom: 34, left: 28 }}>
        <LogoTile id="calendar" box={70} size={42} rotate={-6} />
      </View>
      <View className="absolute" style={{ bottom: 56, right: 18 }}>
        <LogoTile id="outlook" box={70} size={42} rotate={3} />
      </View>
      <View
        className="absolute h-[68px] w-[68px] items-center justify-center rounded-full bg-brand"
        style={{ left: 116, top: 81, boxShadow: '0 8px 20px rgba(254,206,29,.45)' }}
      >
        <Icon name="link" size={32} strokeWidth={2.4} />
      </View>
      <View className="absolute" style={{ bottom: 10, right: 118 }}>
        <Icon name="sparkle" size={20} strokeWidth={1.5} color={colors.brand.DEFAULT} fill={colors.brand.DEFAULT} />
      </View>
    </View>
  );
}

function Intro() {
  const { md } = useAppColumns('narrow');
  const { lg } = useBreakpoint();
  return (
    <Step
      header={
        <TopBar
          crumbs={[['Accueil', '/accueil'], ['Mon profil', '/profil'], ['Outils connectés']]}
          backTo="/profil"
          right={
            <Pressable accessibilityRole="button" onPress={() => go('/profil')} className="px-2">
              <Text className="text-[13px] font-medium text-muted">Passer</Text>
            </Pressable>
          }
        />
      }
      bottom={
        <Button className={ctaButton(md)} right={<Arrow />} onPress={() => go('/outils/comptes')}>
          Continuer
        </Button>
      }
    >
      {/* Desktop: text + benefits on the left, illustration on the right. */}
      <View className={lg ? 'flex-row-reverse items-center gap-10 pt-6' : ''}>
        <IntroArt desk={lg} />
        <View className={lg ? 'min-w-0 flex-1' : ''}>
          <Text
            accessibilityRole="header"
            className={cn('font-display font-black leading-tight', lg ? 'text-[32px]' : 'mt-3 text-[28px]')}
          >
            Connectez vos outils
          </Text>
          <Text className="mt-2 text-[15px] leading-snug text-muted">
            Reliez vos comptes pour simplifier votre recherche d’emploi et centraliser vos candidatures. Fini les
            onglets ouverts par dizaines.
          </Text>
          <View className="mt-5 gap-3.5">
            {(
              [
                ['mail', 'Suivez vos réponses\nau même endroit'],
                ['calendar-days', 'Ajoutez automatiquement\nvos entretiens'],
                ['notebook-text', 'Retrouvez vos notes\net documents'],
              ] as [IconName, string][]
            ).map(([ic, t]) => (
              <View key={ic} className="flex-row items-center gap-3.5">
                <SoftIcon icon={ic} />
                <Text className="text-[14px] leading-snug">{t}</Text>
              </View>
            ))}
          </View>
        </View>
      </View>
    </Step>
  );
}

function Comptes() {
  const { md } = useAppColumns('narrow');
  const [sel, setSel] = useState(picked);
  const done = connected();
  const toggle = (id: Service) => setSel(store.toggleInList<Service>('toolsPicked', id));
  return (
    <Step
      px={20}
      header={
        <TopBar crumbs={[['Accueil', '/accueil'], ['Mon profil', '/profil'], ['Outils connectés']]} backTo="/outils" />
      }
      bottom={
        <Button
          className={cn(ctaButton(md), !sel.length && 'bg-[#ECEEF1] opacity-100')}
          textClassName={cn(!sel.length && 'text-faint')}
          right={<Icon name="arrow-right" size={20} strokeWidth={2.4} color={sel.length ? colors.ink : colors.faint} />}
          disabled={!sel.length}
          onPress={() => go(sel.includes('gmail') ? '/outils/gmail' : '/outils/connectes')}
        >
          {`Continuer (${sel.length})`}
        </Button>
      }
    >
      <Text accessibilityRole="header" className="text-center font-display text-[24px] font-bold">
        Connecter un compte
      </Text>
      <Text className="mt-1.5 max-w-[300px] self-center text-center text-[13.5px] leading-snug text-muted">
        Choisissez les services à connecter. Vous pourrez en ajouter d’autres plus tard.
      </Text>
      <View className="mt-5 gap-2.5">
        {SERVICES.map((s) => {
          const on = sel.includes(s.id);
          return (
            <Pressable
              key={s.id}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              onPress={() => toggle(s.id)}
              className={cn(
                'w-full flex-row items-center gap-3.5 rounded-[16px] border bg-white p-3.5',
                on ? 'border-brand' : 'border-line',
              )}
              style={{ boxShadow: card }}
            >
              <ServiceLogo id={s.id} size={38} />
              <View className="min-w-0 flex-1">
                <Text className="text-[14.5px] font-bold">{s.name}</Text>
                <Text className="text-[12.5px] leading-snug text-muted">{s.sub}</Text>
              </View>
              {done.includes(s.id) ? (
                <View className="rounded-full bg-success-soft px-2.5 py-1">
                  <Text className="text-[11px] font-semibold text-success">Connecté</Text>
                </View>
              ) : (
                <View
                  className={cn(
                    'h-5 w-5 shrink-0 items-center justify-center rounded-full border-[1.5px]',
                    on ? 'border-brand' : 'border-[#C9CED6]',
                  )}
                >
                  {on && <View className="h-2.5 w-2.5 rounded-full bg-brand" />}
                </View>
              )}
              <Chevron />
            </Pressable>
          );
        })}
      </View>
    </Step>
  );
}

function Gmail() {
  const { md } = useAppColumns('narrow');
  const connect = () => {
    store.set('toolsConnected', [...new Set([...connected(), 'gmail'])]);
    go('/outils/connecte', true);
  };
  return (
    <Step
      header={
        <TopBar
          crumbs={[['Accueil', '/accueil'], ['Mon profil', '/profil'], ['Outils connectés']]}
          backTo="/outils/comptes"
          title={<Text className="text-[13px] font-medium">{`1 sur ${Math.max(1, picked().length)}`}</Text>}
        />
      }
      bottom={
        <View className={md ? 'w-full' : ''}>
          <Button className="relative" right={<Arrow />} onPress={connect}>
            Se connecter avec Google
          </Button>
          <View
            pointerEvents="none"
            className="absolute left-2 top-2 h-9 w-9 items-center justify-center rounded-full bg-white"
          >
            <ServiceLogo id="google" size={20} />
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => toast('Démo : le choix du compte se fait sur la page Google, non ouverte ici.')}
            className="w-full items-center py-2.5"
          >
            <Text className="text-[13px] text-muted">Utiliser une autre adresse</Text>
          </Pressable>
        </View>
      }
    >
      <View className="mt-3 items-center">
        <LogoTile id="gmail" box={84} size={50} />
      </View>
      <Text accessibilityRole="header" className="mt-4 text-center font-display text-[25px] font-bold">
        Connecter Gmail
      </Text>
      <Text className="mt-1 text-center text-[14px] text-muted">Kenno pourra, avec votre autorisation :</Text>
      <View className="mt-4 gap-3 rounded-[16px] bg-field p-4">
        {[
          'Lire vos e-mails (sans envoyer de message)',
          'Détecter les réponses des recruteurs',
          'Identifier les invitations à un entretien',
          'Classer automatiquement les e-mails liés à vos candidatures',
        ].map((t) => (
          <View key={t} className="flex-row gap-3">
            <View className="mt-px">
              <GreenCheck />
            </View>
            <Text className="min-w-0 flex-1 text-[13.5px] leading-snug">{t}</Text>
          </View>
        ))}
      </View>
      <View className="mt-5 flex-row items-start gap-3 px-1">
        <Icon name="shield-check" size={20} strokeWidth={2} />
        <Text className="min-w-0 flex-1 text-[12.5px] leading-snug text-muted">
          Vos données sont sécurisées et utilisées uniquement pour votre recherche d’emploi.
        </Text>
      </View>
    </Step>
  );
}

function Connecte() {
  const { md } = useAppColumns('narrow');
  return (
    <Step
      header={
        <TopBar
          crumbs={[['Accueil', '/accueil'], ['Mon profil', '/profil'], ['Outils connectés']]}
          backTo="/outils/connectes"
        />
      }
      bottom={
        <Button className={ctaButton(md)} right={<Arrow />} onPress={() => go('/outils/connectes')}>
          Continuer
        </Button>
      }
    >
      <View className="relative mt-2 h-[124px] w-[124px] items-center justify-center self-center rounded-full bg-success-soft">
        <LogoTile id="gmail" box={76} size={46} />
        <View className="absolute bottom-[14px] right-[14px] rounded-full border-[3px] border-white">
          <GreenCheck box={32} size={16} />
        </View>
      </View>
      <Text accessibilityRole="header" className="mt-4 text-center font-display text-[25px] font-bold">
        Gmail connecté
      </Text>
      <Text className="mt-2 max-w-[320px] self-center text-center text-[14px] leading-snug text-muted">
        Votre compte a été connecté avec succès. Kenno va maintenant analyser vos e-mails liés à vos candidatures.
      </Text>
      <View className="mt-5 gap-3 rounded-[16px] bg-field p-4">
        {(
          [
            ['mail', '1 245 e-mails analysés'],
            ['message-square', '12 réponses détectées'],
            ['calendar-days', '3 entretiens ajoutés'],
            ['file-text', '6 pièces jointes importées'],
          ] as [IconName, string][]
        ).map(([ic, t]) => (
          <View key={ic} className="flex-row items-center gap-3">
            <SoftIcon icon={ic} box={32} size={16} />
            <Text className="text-[14px]">{t}</Text>
          </View>
        ))}
      </View>
      <Text className="mt-2 text-center text-[11px] text-faint">
        Chiffres de démonstration : aucune boîte mail n’est réellement lue.
      </Text>
    </Step>
  );
}

function Connectes() {
  const { md } = useAppColumns('narrow');
  const [done, setDone] = useState(connected);
  const list = [...SERVICES].sort((a, b) => Number(done.includes(b.id)) - Number(done.includes(a.id)));
  const connect = (id: Service) => {
    setDone(store.set('toolsConnected', [...new Set([...done, id])]));
    toast('Connexion simulée dans la démo.');
  };
  const disconnect = async (id: Service) => {
    const ok = await confirm({
      icon: 'plug',
      title: 'Déconnecter ce compte ?',
      message: 'Kenno n’aura plus accès à ce service.',
      cancelLabel: 'Continuer',
      confirmLabel: 'Déconnecter',
    });
    if (ok)
      setDone(
        store.set(
          'toolsConnected',
          done.filter((x) => x !== id),
        ),
      );
  };
  const userEmail = store.get<any>('user', {})?.email || store.get<any>('profile', {})?.email || 'Compte connecté';
  return (
    <Step
      px={20}
      header={
        <TopBar crumbs={[['Accueil', '/accueil'], ['Mon profil', '/profil'], ['Outils connectés']]} backTo="/profil" />
      }
      bottom={
        <View className={md ? 'w-full' : ''}>
          <Button right={<Arrow />} onPress={() => go('/profil')}>
            Terminer
          </Button>
          <Pressable accessibilityRole="button" onPress={() => go('/accueil')} className="w-full items-center py-2.5">
            <Text className="text-[14px] font-bold text-info">Plus tard</Text>
          </Pressable>
        </View>
      }
    >
      <Text accessibilityRole="header" className="text-center font-display text-[24px] font-bold">
        Comptes connectés
      </Text>
      <Text className="mt-1.5 max-w-[300px] self-center text-center text-[13.5px] leading-snug text-muted">
        Vous pouvez ajouter, modifier ou supprimer vos connexions à tout moment.
      </Text>
      <View className="mt-5 gap-2.5">
        {list.map((s) => {
          const on = done.includes(s.id);
          return (
            <View
              key={s.id}
              className="flex-row items-center gap-3.5 rounded-[16px] border border-line bg-white p-3.5"
              style={{ boxShadow: card }}
            >
              <ServiceLogo id={s.id} size={38} />
              <View className="min-w-0 flex-1">
                <Text className="text-[14.5px] font-bold">{s.name}</Text>
                <Text numberOfLines={1} className="text-[12.5px] text-muted">
                  {on ? userEmail : 'Non connecté'}
                </Text>
              </View>
              {on ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Déconnecter ${s.name}`}
                  onPress={() => disconnect(s.id)}
                  className="rounded-full bg-success-soft px-3 py-1.5"
                >
                  <Text className="text-[12px] font-semibold text-success">Connecté</Text>
                </Pressable>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => connect(s.id)}
                  className="rounded-full border-[1.5px] border-line bg-white px-3.5 py-1.5"
                >
                  <Text className="text-[12.5px] font-bold">Connecter</Text>
                </Pressable>
              )}
              <Chevron />
            </View>
          );
        })}
      </View>
    </Step>
  );
}

const STEPS: Record<OutilsStep, () => ReactNode> = {
  intro: Intro,
  comptes: Comptes,
  gmail: Gmail,
  connecte: Connecte,
  connectes: Connectes,
};

export function OutilsScreen({ step = 'intro' }: { step?: string }) {
  const Screen = STEPS[step as OutilsStep] || Intro;
  return <Screen />;
}
