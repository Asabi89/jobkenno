/**
 * Mockups #46 Centre d’aide (/faq), #47 Nous contacter (/contact/:topic?) and #48 Conditions d’utilisation
 * (/conditions) — prototype frontend/js/pages/p46-aide.js (ecrana/01E1122C…, 2158D1F0…, 00ABBFD3…). App-style pages
 * (back arrow + title), also reachable signed out from the login footer; signed in they keep the app navigation
 * (AppShell). The support e-mail and phone number are the mockups' placeholders, and the demo has no server:
 * nothing is sent. Legal texts are drafts to be validated before going live.
 */
import { router, type Href } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Linking, Platform, Pressable, ScrollView, TextInput, View, useWindowDimensions, type ScrollViewInstance, type TextInputInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { HelpAside, centred } from '@/shared/layout';
import { isSignedIn, useSignedIn } from '@/shared/session';
import { store } from '@/shared/storage';
import { colors, shadows } from '@/shared/theme/tokens';
import { Breadcrumb, Button, Grid, Icon, IconButton, OutlineField, Text, cn, inputStyle, toast, typo, useBreakpoint, type IconName } from '@/shared/ui';

import { supportApi, type SupportContact } from '../api';

export type AidePage = 'faq' | 'contact' | 'conditions';

// Repli le temps que l'API réponde ; l'e-mail réel est servi par /support/contact/ (SUPPORT_EMAIL).
const SUPPORT_FALLBACK = { email: 'support@kenno.fr', hours: 'Lun. – Ven. 9h – 18h (CET)' };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const go = (href: string) => router.push(href as Href);
const openUrl = (url: string, fail: string) => Linking.openURL(url).catch(() => toast(fail));
const card = { boxShadow: shadows.card };

/** Canaux de contact réellement ouverts (e-mail, téléphone si configuré). */
function useSupportContact(): SupportContact {
  const [c, setC] = useState<SupportContact>({ email: SUPPORT_FALLBACK.email, hours: SUPPORT_FALLBACK.hours, chat: false });
  useEffect(() => {
    let active = true;
    supportApi
      .getContact()
      .then((r) => {
        if (active && r) setC(r);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);
  return c;
}

/* ------------------------------------------------------------------ Centre d’aide */

const TOPICS: [IconName, string, string, string][] = [
  ['file-text', 'Candidatures', 'Postuler et suivre mes candidatures', '/candidatures'],
  ['calendar', 'Entretiens', 'Planifier et gérer mes entretiens', '/entretiens'],
  ['message-square-text', 'Messagerie', 'Échanger avec les recruteurs', '/messages'],
  ['user-round', 'Profil', 'Gérer mon profil et mes documents', '/profil'],
  ['bell', 'Notifications', 'Configurer mes alertes', '/alertes'],
  ['settings', 'Paramètres', 'Préférences et confidentialité', '/parametres'],
];

const FAQ: [string, string][] = [
  ['Comment postuler à une offre ?', 'Ouvrez l’offre puis touchez « Postuler ». Pour les offres Kenno, le formulaire reprend votre profil et votre CV ; pour les autres, Kenno vous redirige vers le site de l’entreprise et garde la candidature dans votre suivi, « à finaliser ».'],
  ['Comment suivre l’état de ma candidature ?', 'Dans l’onglet Candidatures : chaque candidature affiche son statut (envoyée, en cours, entretien, refusée). Touchez-la pour voir l’historique et vos notes.'],
  ['Comment planifier ou rejoindre un entretien ?', 'Les entretiens proposés par les recruteurs apparaissent dans « Mes entretiens » (onglet Candidatures). Le bouton « Rejoindre » ouvre la visio le jour J ; « … » permet de l’ajouter à votre agenda ou de demander un autre créneau.'],
  ['Comment échanger avec un recruteur ?', 'Touchez l’icône messages en haut de l’écran : vous y retrouvez chaque conversation, liée à l’offre et à votre candidature.'],
  ['Comment modifier mon profil ?', 'Onglet Profil, puis « Modifier » ou la tuile à mettre à jour (informations, CV, expériences, compétences, préférences).'],
  ['Comment est calculé le score de match ?', 'Il compare les compétences demandées aux vôtres, votre expérience et vos préférences (lieu, contrat, télétravail). C’est une aide pour trier, pas une promesse d’embauche : le recruteur reste seul juge.'],
  ['Mon CV est-il visible par tout le monde ?', 'Non. Il n’est envoyé qu’aux entreprises auxquelles vous postulez. Réglez qui peut voir votre profil dans Paramètres › Visibilité du profil.'],
  ['Comment supprimer mon compte ?', 'Paramètres › Données personnelles › Demander la suppression, ou un message depuis « Nous contacter » (sujet « Données personnelles »).'],
];

function Question({ q, a, md }: { q: string; a: string; md: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <View className="px-3.5">
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} className={cn('flex-row items-center justify-between gap-3', md ? 'py-3' : 'py-2.5')}>
        <Text className={cn('flex-1', md ? 'text-[14.5px]' : 'text-[12px]')}>{q}</Text>
        <View style={open ? { transform: [{ rotate: '180deg' }] } : undefined}>
          <Icon name="chevron-down" size={18} strokeWidth={2.2} />
        </View>
      </Pressable>
      {open && <Text className={cn('pb-3 leading-relaxed text-muted', md ? 'text-[13.5px]' : 'text-[11.5px]')}>{a}</Text>}
    </View>
  );
}

function Rows({ children }: { children: ReactNode[] }) {
  return (
    <>
      {children.map((c, k) => (
        <View key={k} className={k ? 'border-t border-line' : ''}>
          {c}
        </View>
      ))}
    </>
  );
}

function Aide({ md }: { md: boolean }) {
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
  const [faqList, setFaqList] = useState<[string, string][]>(FAQ);
  const contact = useSupportContact();

  useEffect(() => {
    let active = true;
    supportApi
      .getFaq()
      .then((items) => {
        if (!active) return;
        if (Array.isArray(items) && items.length > 0) {
          setFaqList(items.map((i) => [i.question, i.answer]));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const needle = q.trim().toLowerCase();
  const list = needle ? faqList.filter(([qq, a]) => `${qq} ${a}`.toLowerCase().includes(needle)) : all ? faqList : faqList.slice(0, 5);
  const h3 = cn('font-display font-bold', md ? 'text-[18px]' : 'text-[16px]');
  return (
    <>
      <Text accessibilityRole="header" className={cn('font-display font-bold leading-tight', md ? 'text-[24px]' : 'text-[19px]')}>
        Comment pouvons-nous vous aider ?
      </Text>
      <Text className={cn('mt-1 text-muted', md ? 'text-[14.5px]' : 'text-[13px]')}>Trouvez rapidement des réponses à vos questions.</Text>
      <View className="mt-3.5 h-11 flex-row items-center gap-3 rounded-full bg-field px-4">
        <Icon name="search" size={20} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder="Rechercher une question, un sujet…"
          placeholderTextColor={colors.faint}
          accessibilityLabel="Rechercher dans l’aide"
          className="h-full min-w-0 flex-1 text-[13.5px] text-ink"
          style={inputStyle()}
        />
      </View>
      {!needle && (
        <>
          <Text accessibilityRole="header" className={cn(h3, 'mt-5')}>
            Sujets populaires
          </Text>
          <Grid
            className="mt-2"
            items={TOPICS}
            cols={md ? 3 : 2}
            gap={md ? 10 : 8}
            render={([ic, t, s, to]) => (
              <Pressable accessibilityRole="link" onPress={() => go(to)} className={cn('flex-1 flex-row rounded-[12px] border border-line bg-white', md ? 'gap-3 p-3' : 'gap-2.5 p-2.5')} style={card}>
                <View className="mt-0.5">
                  <Icon name={ic} size={md ? 22 : 20} strokeWidth={1.8} />
                </View>
                <View className="min-w-0 flex-1">
                  <Text className={cn('font-semibold', md ? 'text-[14px]' : 'text-[12px]')}>{t}</Text>
                  <Text className={cn('leading-snug text-muted', md ? 'text-[12.5px]' : 'text-[10.5px]')}>{s}</Text>
                </View>
                <Icon name="chevron-right" size={16} />
              </Pressable>
            )}
          />
        </>
      )}
      <View className="mt-5 flex-row items-center justify-between">
        <Text accessibilityRole="header" className={h3}>
          Questions fréquentes
        </Text>
        {!needle && !all && (
          <Pressable accessibilityRole="button" onPress={() => setAll(true)}>
            <Text className="text-[13px] text-muted">Voir toutes</Text>
          </Pressable>
        )}
      </View>
      <View className="mt-2.5 rounded-[14px] border border-line bg-white" style={card}>
        {list.length ? (
          <Rows>
            {list.map(([qq, a]) => (
              <Question key={qq} q={qq} a={a} md={md} />
            ))}
          </Rows>
        ) : (
          <Text className="px-4 py-5 text-center text-[13px] text-muted">Aucune question ne correspond. Écrivez-nous, on vous répond.</Text>
        )}
      </View>
      <Text accessibilityRole="header" className={cn(h3, 'mt-5')}>
        Nous contacter
      </Text>
      <Pressable accessibilityRole="link" onPress={() => go('/contact')} className="mt-2.5 flex-row items-center gap-3.5 rounded-[14px] bg-brand-softer p-3" style={card}>
        <View className="h-12 w-12 items-center justify-center rounded-full bg-brand-soft">
          <Icon name="mail" size={24} strokeWidth={1.9} />
        </View>
        <View className="min-w-0 flex-1">
          <Text className="text-[13.5px] font-semibold">Envoyer une demande</Text>
          <Text className="text-[12px] leading-snug text-muted">{'Vous ne trouvez pas la réponse ?\nNotre équipe est là pour vous aider.'}</Text>
        </View>
        <Icon name="chevron-right" size={20} />
      </Pressable>
      <View className="mt-2.5 flex-row gap-2.5">
        {(
          [
            ['mail', 'Nous écrire', contact.email || SUPPORT_FALLBACK.email, () => openUrl(`mailto:${contact.email || SUPPORT_FALLBACK.email}`, 'Aucune application e-mail configurée sur cet appareil.')],
            contact.phone
              ? ['phone', 'Nous appeler', `${contact.hours || SUPPORT_FALLBACK.hours}\n${contact.phone}`, () => openUrl(`tel:${contact.phone}`, 'Impossible de lancer l’appel sur cet appareil.')]
              : ['message-square-text', 'Envoyer une demande', 'Réponse sous 24 h ouvrées', () => go('/contact')],
          ] as [IconName, string, string, () => void][]
        ).map(([ic, t, s, onPress]) => (
          <Pressable key={t} accessibilityRole="button" onPress={onPress} className="flex-1 flex-row items-center gap-3 rounded-[14px] border border-line bg-white p-3" style={card}>
            <Icon name={ic} size={22} strokeWidth={1.8} />
            <View className="min-w-0 flex-1">
              <Text className="text-[12.5px] font-semibold">{t}</Text>
              <Text className="text-[11px] leading-snug text-muted">{s}</Text>
            </View>
            <Icon name="chevron-right" size={16} />
          </Pressable>
        ))}
      </View>
    </>
  );
}

/* ------------------------------------------------------------------ Nous contacter */

const SUBJECTS: [string, string][] = [['question', 'Question sur Kenno'], ['bug', 'Problème technique'], ['data', 'Données personnelles'], ['recruiter', 'Je suis recruteur'], ['other', 'Autre']];

type StoredUser = { email?: string; firstName?: string; lastName?: string };

function Contact({ md, topic: initial }: { md: boolean; topic: string }) {
  const normTopic = initial === 'donnees' ? 'data' : initial === 'recruteur' ? 'recruiter' : initial === 'autre' ? 'other' : initial;
  const [topic, setTopic] = useState(SUBJECTS.some(([id]) => id === normTopic) ? normTopic : '');
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState(() => (isSignedIn() ? store.get<StoredUser>('user', {}).email || '' : ''));
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const emailRef = useRef<TextInputInstance>(null);
  const messageRef = useRef<TextInputInstance>(null);
  const contact = useSupportContact();
  const small = (s: string, cls = '') => <Text className={cn('mt-0.5 leading-snug text-muted', md ? 'text-[11.5px]' : 'text-[10px]', cls)}>{s}</Text>;
  const tile = (ic: IconName, title: string, body: ReactNode, onPress: () => void) => (
    <Pressable key={title} accessibilityRole="button" onPress={onPress} className={cn('min-w-0 flex-1 rounded-[12px] border border-line bg-white', md ? 'p-3' : 'p-2.5')} style={card}>
      <View className="w-full flex-row items-start justify-between">
        <Icon name={ic} size={md ? 28 : 24} strokeWidth={1.7} />
        <Icon name="chevron-right" size={16} />
      </View>
      <Text className={cn('mt-2.5 font-semibold', md ? 'text-[13px]' : 'text-[11.5px]')}>{title}</Text>
      {body}
    </Pressable>
  );
  const submit = async () => {
    const e: Record<string, string> = {};
    if (!topic) e.topic = 'Choisissez un sujet.';
    if (!EMAIL_RE.test(email)) e.email = 'Cette adresse e-mail a l’air un peu bancale.';
    if (message.trim().length < 10) e.message = 'Quelques mots de plus, s’il vous plaît (10 caractères minimum).';
    setErrors(e);
    const first = Object.keys(e)[0];
    if (first === 'topic') return setOpen(true);
    if (first) return (first === 'email' ? emailRef : messageRef).current?.focus();
    
    setSending(true);
    try {
      const u = store.get<StoredUser>('user', {});
      const name = `${u.firstName || ''} ${u.lastName || ''}`.trim() || 'Candidat Kenno';
      const res = await supportApi.sendTicket({
        name,
        email,
        topic,
        subject: SUBJECTS.find(([id]) => id === topic)?.[1] || 'Demande de support',
        message: message.trim(),
      });
      toast(`Demande envoyée ! Référence : #${res.reference || res.id?.slice(0, 8)}`, 'success');
      setMessage('');
    } catch (err: any) {
      toast(err?.message || 'Erreur lors de l’envoi de la demande. Réessayez.', 'error');
    } finally {
      setSending(false);
    }
  };
  const field = cn('w-full flex-row items-center gap-2.5 rounded-[12px] border border-line bg-white px-3.5', md ? 'h-11' : 'h-10');
  const fieldText = md ? 'text-[13.5px]' : 'text-[12.5px]';
  const err = (k: string) => (errors[k] ? <Text className={typo.error}>{errors[k]}</Text> : null);
  return (
    <>
      <Text className={cn('leading-snug', md ? 'text-[17px]' : 'text-[14px]')}>Une question ? Notre équipe est là pour vous aider.</Text>
      <Text className={cn('mt-0.5 text-muted', md ? 'text-[14px]' : 'text-[12px]')}>Choisissez le moyen de contact qui vous convient.</Text>
      <View className="mt-3.5 flex-row gap-2">
        {/* Inline (et non via tile()) : le linter n'autorise l'accès à une ref que dans un handler JSX. */}
        <Pressable
          accessibilityRole="button"
          onPress={() => messageRef.current?.focus()}
          className={cn('min-w-0 flex-1 rounded-[12px] border border-line bg-white', md ? 'p-3' : 'p-2.5')}
          style={card}
        >
          <View className="w-full flex-row items-start justify-between">
            <Icon name="file-text" size={md ? 28 : 24} strokeWidth={1.7} />
            <Icon name="chevron-right" size={16} />
          </View>
          <Text className={cn('mt-2.5 font-semibold', md ? 'text-[13px]' : 'text-[11.5px]')}>Formulaire</Text>
          {small('Décrivez votre demande ci-dessous, réponse sous 24 h ouvrées')}
        </Pressable>
        {tile(
          'mail',
          'Email',
          <>
            {small('Écrivez-nous directement')}
            <Text className={cn('mt-1.5 text-muted', md ? 'text-[11px]' : 'text-[9.5px]')}>{(contact.email || SUPPORT_FALLBACK.email).replace('@', '@​')}</Text>
          </>,
          () => openUrl(`mailto:${contact.email || SUPPORT_FALLBACK.email}`, 'Aucune application e-mail configurée sur cet appareil.'),
        )}
        {contact.phone
          ? tile(
              'phone',
              'Appeler',
              <>
                {small(contact.hours || SUPPORT_FALLBACK.hours)}
                {small(contact.phone, 'mt-1.5')}
              </>,
              () => openUrl(`tel:${contact.phone}`, 'Impossible de lancer l’appel sur cet appareil.'),
            )
          : null}
      </View>
      <View className="mt-4 rounded-[16px] border border-line bg-white p-3.5" style={card}>
        <Text accessibilityRole="header" className="font-display text-[17px] font-bold">
          Envoyer une demande
        </Text>
        <Text className="mt-0.5 text-[12.5px] leading-snug text-muted">Remplissez le formulaire ci-dessous et notre équipe vous répondra rapidement.</Text>
        <View className="mt-3 gap-2.5">
          <View style={{ zIndex: 10 }}>
            <Pressable accessibilityRole="combobox" accessibilityLabel="Sujet de votre demande" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} className={field} style={errors.topic ? { boxShadow: `0 0 0 1px ${colors.danger.DEFAULT}` } : undefined}>
              <Text className={cn('flex-1', fieldText, !topic && 'text-faint')}>{SUBJECTS.find(([id]) => id === topic)?.[1] ?? 'Sujet de votre demande'}</Text>
              <Icon name="chevron-down" size={18} strokeWidth={2.2} />
            </Pressable>
            {open && (
              <View className="absolute inset-x-0 overflow-hidden rounded-[12px] border border-line bg-white py-1" style={{ top: md ? 48 : 44, boxShadow: '0 8px 24px rgba(17,17,17,0.12)' }}>
                {SUBJECTS.map(([id, label]) => (
                  <Pressable
                    key={id}
                    accessibilityRole="menuitem"
                    accessibilityState={{ selected: id === topic }}
                    onPress={() => {
                      setTopic(id);
                      setOpen(false);
                      setErrors(({ topic: _drop, ...rest }) => rest);
                    }}
                    className={cn('h-10 justify-center px-3.5', id === topic && 'bg-brand-softer')}
                  >
                    <Text className={cn('text-[13.5px]', id === topic && 'font-semibold')}>{label}</Text>
                  </Pressable>
                ))}
              </View>
            )}
            {err('topic')}
          </View>
          <OutlineField
            ref={emailRef}
            icon="mail"
            value={email}
            onChangeText={setEmail}
            placeholder="Adresse email"
            accessibilityLabel="Adresse email"
            autoComplete="email"
            keyboardType="email-address"
            autoCapitalize="none"
            className={md ? 'h-11' : 'h-10'}
            error={errors.email}
          />
          <View>
            <View className="flex-row gap-2.5 rounded-[12px] border border-line bg-white px-3.5 py-3" style={errors.message ? { boxShadow: `0 0 0 1px ${colors.danger.DEFAULT}` } : undefined}>
              <View className="mt-0.5">
                <Icon name="file-text" size={18} color={colors.muted} />
              </View>
              <TextInput
                ref={messageRef}
                multiline
                maxLength={1500}
                value={message}
                onChangeText={setMessage}
                accessibilityLabel="Décrivez votre demande"
                placeholder="Décrivez votre demande…"
                placeholderTextColor={colors.faint}
                className={cn('min-w-0 flex-1 text-ink', fieldText)}
                style={[inputStyle(), { height: 3 * (md ? 13.5 : 12.5) * 1.625, lineHeight: (md ? 13.5 : 12.5) * 1.625, textAlignVertical: 'top' }]}
              />
            </View>
            {err('message')}
          </View>
        </View>
        <Button className="mt-3 h-11" textClassName="text-[14.5px]" disabled={sending} right={!sending ? <Icon name="arrow-right" size={20} strokeWidth={2.4} /> : undefined} onPress={submit}>
          {sending ? 'Envoi en cours...' : 'Envoyer la demande'}
        </Button>
        <Text className="mt-2.5 text-center text-[11.5px] text-muted">
          Temps de réponse moyen : <Text className="text-[11.5px] text-ink">moins de 24h</Text> (hors week-end).
        </Text>
      </View>
      <Text accessibilityRole="header" className={cn('mt-5 font-display font-bold', md ? 'text-[18px]' : 'text-[16px]')}>
        Autres informations
      </Text>
      <View className="mt-2.5 rounded-[14px] border border-line bg-white" style={card}>
        <Rows>
          {(
            [
              ['circle-help', 'Centre d’aide', 'Consultez nos guides et FAQ', '/faq'],
              ['file-text', 'Conditions d’utilisation', 'Consultez nos conditions', '/conditions'],
              ['shield-check', 'Politique de confidentialité', 'Comment nous protégeons vos données', '/confidentialite'],
            ] as [IconName, string, string, string][]
          ).map(([ic, t, s, to]) => (
            <Pressable key={t} accessibilityRole="link" onPress={() => go(to)} className="flex-row items-center gap-3.5 px-3.5 py-2.5">
              <Icon name={ic} size={22} strokeWidth={1.9} />
              <View className="min-w-0 flex-1">
                <Text className="text-[13px] font-medium">{t}</Text>
                <Text className="text-[11.5px] text-muted">{s}</Text>
              </View>
              <Icon name="chevron-right" size={16} />
            </Pressable>
          ))}
        </Rows>
      </View>
      <View className="mt-3 flex-row items-center gap-4 rounded-[14px] bg-brand-softer p-3.5">
        <Icon name="clock-3" size={32} strokeWidth={1.8} />
        <Text className="flex-1 text-[12px] leading-relaxed text-muted">
          <Text className="text-[13.5px] font-semibold text-ink">{'Horaires de support\n'}</Text>
          {'Lundi - Vendredi : 9h - 18h (CET)\nSamedi - Dimanche : Fermé'}
        </Text>
      </View>
    </>
  );
}

/* ------------------------------------------------------------------ Conditions d’utilisation */

const TERMS: [string, string][] = [
  ['Présentation de Kenno', 'Kenno est une application qui met en relation des candidats et des recruteurs. Notre objectif est de faciliter la recherche d’emploi et le processus de recrutement à travers une plateforme sécurisée, simple et intuitive.'],
  ['Création de compte', 'Pour utiliser certaines fonctionnalités de Kenno, vous devez créer un compte. Vous vous engagez à fournir des informations exactes, complètes et à jour lors de l’inscription, et à maintenir ces informations à jour. Vous devez avoir au moins 16 ans.'],
  ['Utilisation du service', 'Kenno vous permet de consulter des offres d’emploi, de postuler, d’échanger avec des recruteurs et de gérer vos candidatures. Vous vous engagez à utiliser le service conformément aux lois et règlements en vigueur, et à ne pas en faire un usage frauduleux ou abusif.'],
  ['Responsabilités des utilisateurs', 'Vous êtes responsable des informations que vous partagez sur Kenno, notamment celles figurant dans votre profil, votre CV et vos messages. Pas de contenu faux ou trompeur, pas de spam aux recruteurs, pas d’extraction automatisée des offres ou des profils.'],
  ['Propriété intellectuelle', 'L’application, sa marque, ses contenus et son code appartiennent à Kenno. Vous gardez la propriété de vos contenus (CV, lettres, messages) et nous autorisez seulement à les traiter pour fournir le service.'],
  ['Données personnelles', 'Vos données sont traitées conformément à notre Politique de confidentialité et au RGPD : elles ne sont partagées qu’avec les entreprises auxquelles vous postulez et nos prestataires techniques. Vous pouvez y accéder, les rectifier, les exporter ou les supprimer.'],
  ['Suspension et suppression de compte', 'Vous pouvez supprimer votre compte à tout moment. Nous pouvons suspendre un compte qui ne respecte pas ces conditions, après vous en avoir informé sauf urgence, avec possibilité de contester la décision.'],
  ['Limitation de responsabilité', 'Le score de match est une aide au tri, pas une promesse d’entretien ou d’embauche : les décisions de recrutement appartiennent aux entreprises. Kenno n’est pas responsable du contenu des sites externes vers lesquels certaines offres redirigent.'],
  ['Modifications des conditions', 'Nous pouvons faire évoluer ces conditions. Nous vous préviendrons de tout changement important avant son entrée en vigueur. Ces conditions sont soumises au droit français.'],
  ['Nous contacter', 'Une question sur ces conditions ? Écrivez-nous depuis la page « Nous contacter » : notre équipe vous répond sous 24 h ouvrées.'],
];

function Num({ n, size }: { n: number; size: number }) {
  return (
    <View className="shrink-0 items-center justify-center rounded-full bg-brand" style={{ width: size, height: size }}>
      <Text className="font-display font-black" style={{ fontSize: size * 0.48, lineHeight: size * 0.62 }}>
        {n}
      </Text>
    </View>
  );
}

function Conditions({ md, jump }: { md: boolean; jump: (y: number) => void }) {
  const top = useRef(0);
  const ys = useRef<number[]>([]);
  const body = cn('leading-relaxed text-muted', md ? 'text-[14px]' : 'text-[11.5px]');
  return (
    <>
      <View className="flex-row items-center gap-3">
        <View className="h-11 w-11 items-center justify-center rounded-full bg-brand-soft">
          <Icon name="file-text" size={20} />
        </View>
        <Text className="text-[12.5px] text-muted">
          <Text className="text-[12.5px] font-semibold text-ink">{'Dernière mise à jour\n'}</Text>
          15 octobre 2024
        </Text>
      </View>
      <Text className={cn('mt-2', body)}>Les présentes conditions d’utilisation régissent l’accès et l’utilisation de l’application Kenno par les candidats.</Text>
      <View className="mt-2.5 flex-row items-start gap-2 rounded-[12px] bg-info-soft px-3 py-2">
        <View className="mt-px">
          <Icon name="info" size={14} strokeWidth={2.2} color={colors.info.DEFAULT} />
        </View>
        <Text className="flex-1 text-[11.5px] leading-snug text-info">Texte de démonstration : à faire relire et valider juridiquement avant la mise en ligne.</Text>
      </View>
      <View accessibilityLabel="Sommaire" className="mt-3 rounded-[14px] border border-line bg-white px-3 py-1" style={card}>
        {TERMS.map(([t], i) => (
          <Pressable key={t} accessibilityRole="link" onPress={() => jump(top.current + (ys.current[i] ?? 0) - 8)} className={cn('flex-row items-center gap-4 border-line', md ? 'py-[7px]' : 'py-[3px]', i < TERMS.length - 1 && 'border-b')}>
            <Num n={i + 1} size={21} />
            <Text className={cn('flex-1', md ? 'text-[14px]' : 'text-[11.5px]')}>{t}</Text>
            <Icon name="chevron-right" size={16} />
          </Pressable>
        ))}
      </View>
      <View className="mt-4" onLayout={(e) => (top.current = e.nativeEvent.layout.y)}>
        {TERMS.map(([t, text], i) => (
          <View key={t} className={cn('py-3', i > 0 && 'border-t border-line')} onLayout={(e) => (ys.current[i] = e.nativeEvent.layout.y)}>
            <View className="flex-row items-center gap-3">
              <Num n={i + 1} size={26} />
              <Text accessibilityRole="header" className={cn('flex-1 font-display font-black', md ? 'text-[20px]' : 'text-[15px]')}>
                {t}
              </Text>
            </View>
            <Text className={cn('mt-1.5', body)}>
              {text}
              {i === 9 ? (
                <>
                  {' '}
                  <Text className={cn('font-semibold text-brand-strong', md ? 'text-[14px]' : 'text-[11.5px]')} onPress={() => go('/contact')}>
                    Nous contacter
                  </Text>
                </>
              ) : null}
            </Text>
          </View>
        ))}
      </View>
    </>
  );
}

/* ------------------------------------------------------------------ page */

const TITLES: Record<AidePage, string> = { faq: 'Centre d’aide', contact: 'Nous contacter', conditions: 'Conditions d’utilisation' };

export function AideScreen({ page, topic = '' }: { page: AidePage; topic?: string }) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { md, lg } = useBreakpoint();
  const signedIn = useSignedIn();
  const scroll = useRef<ScrollViewInstance>(null);
  const bodyTop = useRef(0);
  const back = signedIn ? '/parametres' : '/connexion';
  // Desktop site (≥ 1024 px, signed in, i.e. with the app navigation): breadcrumb + title, help column on the right.
  const desk = lg && signedIn;
  const side = centred(width, 1280, 32);
  // .is-narrow > header: max(12px, (100% - 800px) / 2) around the 12 px of the row.
  const bar = centred(width, 800, 12) - 12;
  const top = desk ? 0 : md ? 24 : 4;
  const header = desk ? (
    <View style={{ paddingHorizontal: side }}>
      <Breadcrumb crumbs={[['Accueil', '/accueil'], [TITLES[page]]]} />
      <Text accessibilityRole="header" className="pb-3 font-display text-[28px] font-bold">
        {TITLES[page]}
      </Text>
    </View>
  ) : (
    <View className="h-14 flex-row items-center gap-2 px-3" style={md ? { marginHorizontal: bar } : undefined}>
      <IconButton accessibilityLabel="Retour" onPress={() => (router.canGoBack() ? router.back() : router.replace(back as Href))}>
        <Icon name="arrow-left" size={24} strokeWidth={2.2} />
      </IconButton>
      <Text accessibilityRole="header" className={cn('font-display font-bold', md ? 'text-[22px]' : 'text-[20px]')}>
        {TITLES[page]}
      </Text>
    </View>
  );
  const content = (
    <>
      {page === 'faq' && <Aide md={md} />}
      {page === 'contact' && <Contact md={md} topic={topic} />}
      {page === 'conditions' && <Conditions md={md} jump={(y) => scroll.current?.scrollTo({ y: bodyTop.current + top + y, animated: false })} />}
    </>
  );
  return (
    <View className="flex-1 bg-canvas" style={{ paddingTop: md ? 0 : insets.top }}>
      {!md && header}
      <ScrollView ref={scroll} className="flex-1" showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {md && header}
        <View
          onLayout={(e) => (bodyTop.current = e.nativeEvent.layout.y)}
          style={{ paddingHorizontal: desk ? side : md ? centred(width, 760, 24) : 20, paddingTop: top, paddingBottom: 32 + (md ? 0 : insets.bottom) }}
        >
          {desk ? (
            <View className="flex-row items-start gap-10">
              <View className="min-w-0 flex-1">{content}</View>
              <View className="w-[360px]" style={Platform.OS === 'web' ? ({ position: 'sticky', top: 24 } as object) : undefined}>
                <HelpAside />
              </View>
            </View>
          ) : (
            content
          )}
        </View>
      </ScrollView>
    </View>
  );
}
