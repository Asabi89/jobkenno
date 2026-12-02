/**
 * Public info pages linked from the login / sign-up footer (prototype frontend/js/pages/p40-infos.js).
 * Routes /faq, /confidentialite, /conditions, /contact (/contact/recruteur preselects the subject).
 * Bare layout without the brand panel: one centred 760 px column from 768 px.
 * Legal texts are drafts for the demo and must be validated before going live.
 */
import { router, type Href } from 'expo-router';
import { useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, TextInput, View, useWindowDimensions, type TextInputInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { colors } from '@/shared/theme/tokens';
import { Button, Field, FieldError, Icon, Logo, PublicFooter, Text, cn, inputStyle, toast, typo, useBreakpoint } from '@/shared/ui';

import { supportApi } from '../api';

export type InfoPage = '/faq' | '/confidentialite' | '/conditions' | '/contact';

const go = (href: string) => router.push(href as Href);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const FAQ = [
  ['Kenno, c’est quoi ?', 'Une app qui compare votre profil (compétences, expérience, préférences) aux offres tech et vous explique pourquoi une offre vous correspond… ou pas. Moins de scroll, plus de candidatures utiles.'],
  ['Est-ce gratuit ?', 'Créer un compte, chercher des offres, voir vos matchs et suivre vos candidatures ne coûte rien aux candidats.'],
  ['Comment est calculé le score de match ?', 'Il compare les compétences demandées aux vôtres, votre niveau d’expérience et vos préférences (lieu, contrat, télétravail). C’est une aide pour trier, pas une promesse d’embauche : le recruteur reste seul juge.'],
  ['Mon CV est-il visible par tout le monde ?', 'Non. Votre CV et votre profil ne sont envoyés qu’à l’entreprise à laquelle vous postulez, et vous pouvez désactiver le partage du profil à chaque candidature.'],
  ['Pourquoi certaines offres m’envoient vers un autre site ?', 'Certaines entreprises reçoivent les candidatures sur leur propre site. Kenno vous y redirige et garde la candidature dans votre suivi avec le statut « à finaliser », pour ne rien oublier.'],
  ['Dois-je connecter Gmail ou mon agenda ?', 'Non, c’est facultatif. Ça sert seulement à repérer les réponses des recruteurs et à ajouter vos entretiens. Vous pouvez déconnecter un compte à tout moment.'],
  ['Comment supprimer mon compte ?', 'Écrivez-nous depuis la page Contact (sujet « Données personnelles ») : on supprime votre compte et vos données, sans questionnaire de rétention, promis.'],
];

const TOPICS = ['Question sur Kenno', 'Problème technique', 'Données personnelles', 'Je suis recruteur', 'Autre'];
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

/** « octobre 2026 » — toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }), without relying on Intl. */
function updated() {
  const d = new Date();
  return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`;
}

const BODY = 'text-[14px] leading-relaxed text-muted';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <Text accessibilityRole="header" className="mt-6 font-display text-[17px] font-bold">
        {title}
      </Text>
      <View className="mt-1.5 gap-2">{children}</View>
    </>
  );
}

const P = ({ children }: { children: ReactNode }) => <Text className={BODY}>{children}</Text>;

/** <ul class="list-disc pl-5 space-y-1">: disc markers in the 20 px indent. */
function List({ items }: { items: string[] }) {
  return (
    <View className="gap-1">
      {items.map((t) => (
        <View key={t} className="pl-5">
          <View className="absolute left-[7px] top-[9px] h-[5px] w-[5px] rounded-full bg-muted" />
          <Text className={BODY}>{t}</Text>
        </View>
      ))}
    </View>
  );
}

function Updated() {
  return (
    <>
      <Text className="mt-1 text-[13px] text-faint">Dernière mise à jour : {updated()}</Text>
      <View className="mt-4 flex-row items-start gap-2.5 rounded-[12px] bg-info-soft px-3.5 py-2.5">
        <View className="mt-px">
          <Icon name="info" size={16} strokeWidth={2.2} color={colors.info.DEFAULT} />
        </View>
        <Text className="text-[12.5px] leading-snug text-info">Texte de démonstration : à faire relire et valider juridiquement avant la mise en ligne.</Text>
      </View>
    </>
  );
}

/** FAQ item (<details>): white, then yellow border + brand-softer/40 when open; the « + » turns into a yellow « × ». */
function Question({ q, a }: { q: string; a: string }) {
  const [open, setOpen] = useState(false);
  return (
    <View className={cn('rounded-[16px] border px-4 py-3.5', open ? 'border-brand bg-brand-softer/40' : 'border-line bg-white')}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} className="flex-row items-center justify-between gap-3">
        <Text className="text-[14.5px] font-bold">{q}</Text>
        <View className={cn('h-7 w-7 shrink-0 items-center justify-center rounded-full', open ? 'bg-brand' : 'bg-field')} style={open ? { transform: [{ rotate: '45deg' }] } : undefined}>
          <Icon name="plus" size={16} strokeWidth={2.4} />
        </View>
      </Pressable>
      {open && <Text className="mt-2 text-[13.5px] leading-relaxed text-muted">{a}</Text>}
    </View>
  );
}

function Faq() {
  return (
    <>
      <Text className="mt-1 text-[15px] text-muted">Les réponses aux questions qu’on nous pose le plus (avant même le café).</Text>
      <View className="mt-5 gap-2.5">
        {FAQ.map(([q, a]) => (
          <Question key={q} q={q} a={a} />
        ))}
      </View>
      <View className="mt-6 flex-row items-center gap-3 rounded-[16px] bg-field p-4">
        <Icon name="message-circle-more" size={24} />
        <Text className="flex-1 text-[13.5px]">
          <Text className="text-[13.5px] font-bold">Pas trouvé votre réponse ?</Text>
          {'\n'}
          <Text className="text-[13.5px] text-muted">Écrivez-nous, on lit tout.</Text>
        </Text>
        <Button variant="pill" accessibilityRole="link" className="h-10 px-4" onPress={() => go('/contact')}>
          Contact
        </Button>
      </View>
    </>
  );
}

function Confidentialite() {
  return (
    <>
      <Updated />
      <Section title="Les données que nous collectons">
        <List
          items={[
            'Compte : nom, adresse e-mail, mot de passe (chiffré).',
            'Profil : CV, compétences, expériences, préférences de recherche.',
            'Candidatures : offres sauvegardées, candidatures et leurs statuts.',
            'Comptes connectés (facultatif) : uniquement ce que vous autorisez, par exemple les e-mails liés à vos candidatures.',
          ]}
        />
      </Section>
      <Section title="Pourquoi nous les utilisons">
        <List
          items={[
            'Vous proposer des offres et calculer votre score de match.',
            'Envoyer vos candidatures aux entreprises que vous choisissez.',
            'Vous prévenir des réponses et des nouvelles offres (désactivable).',
            'Améliorer le service à partir de statistiques anonymisées.',
          ]}
        />
      </Section>
      <Section title="Avec qui nous les partageons">
        <P>Seulement avec l’entreprise à laquelle vous postulez, et avec nos prestataires techniques (hébergement, envoi d’e-mails) tenus à la confidentialité. Nous ne vendons pas vos données.</P>
      </Section>
      <Section title="Combien de temps nous les gardons">
        <P>Tant que votre compte est actif, puis au maximum 2 ans après votre dernière connexion. Vous pouvez demander leur suppression à tout moment.</P>
      </Section>
      <Section title="Vos droits">
        <P>
          Conformément au RGPD, vous pouvez accéder à vos données, les corriger, les supprimer, les récupérer (portabilité) ou vous opposer à certains traitements. Pour cela, passez par la page{' '}
          <Text accessibilityRole="link" onPress={() => go('/contact')} className={`text-[14px] leading-relaxed ${typo.link}`}>
            Contact
          </Text>
          . Vous pouvez aussi saisir la CNIL.
        </P>
      </Section>
      <Section title="Cookies">
        <P>Kenno utilise uniquement le stockage nécessaire à son fonctionnement (session, préférences d’affichage). Pas de publicité, pas de pistage tiers.</P>
      </Section>
    </>
  );
}

function Conditions() {
  return (
    <>
      <Updated />
      <Section title="1. Objet">
        <P>Ces conditions encadrent l’utilisation de Kenno, service qui aide les candidats à trouver des offres d’emploi tech, à y postuler et à suivre leurs candidatures.</P>
      </Section>
      <Section title="2. Votre compte">
        <List items={['Vous devez avoir au moins 16 ans et fournir des informations exactes.', 'Vous êtes responsable de la confidentialité de votre mot de passe.', 'Un compte est personnel : pas de partage, pas de revente.']} />
      </Section>
      <Section title="3. Bon usage">
        <List items={['Ne publiez pas de contenu faux, trompeur ou qui ne vous appartient pas.', 'N’utilisez pas Kenno pour envoyer du spam aux recruteurs.', 'Pas d’extraction automatisée des offres ou des profils.']} />
      </Section>
      <Section title="4. Candidatures et sites tiers">
        <P>Certaines candidatures se finalisent sur le site de l’entreprise. Kenno n’est pas responsable du contenu de ces sites ni des décisions de recrutement.</P>
      </Section>
      <Section title="5. Score de match">
        <P>Le score est une aide au tri fondée sur votre profil et l’offre. Il ne garantit ni un entretien ni une embauche.</P>
      </Section>
      <Section title="6. Suspension et suppression">
        <P>Vous pouvez supprimer votre compte à tout moment. Nous pouvons suspendre un compte qui ne respecte pas ces conditions, après vous en avoir informé sauf urgence.</P>
      </Section>
      <Section title="7. Modifications et droit applicable">
        <P>Nous vous préviendrons de tout changement important. Ces conditions sont soumises au droit français.</P>
      </Section>
    </>
  );
}

/** Subject <select> inside a .field: current value + chevron, options listed under the field. */
function TopicSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={{ zIndex: 10 }}>
      <Pressable
        accessibilityRole="combobox"
        accessibilityLabel="Sujet"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        className="h-[50px] w-full flex-row items-center gap-3 rounded-[14px] bg-field px-4"
      >
        <Icon name="tag" size={21} strokeWidth={1.8} />
        {/* A <select> draws its value 4 px in from its edge. */}
        <Text className="flex-1 pl-1 text-[15px]">{value}</Text>
        <Icon name="chevron-down" size={16} strokeWidth={2} />
      </Pressable>
      {open && (
        <View className="absolute inset-x-0 top-[54px] overflow-hidden rounded-[14px] border border-line bg-white py-1" style={{ boxShadow: '0 8px 24px rgba(17,17,17,0.12)' }}>
          {TOPICS.map((t) => (
            <Pressable
              key={t}
              accessibilityRole="menuitem"
              accessibilityState={{ selected: t === value }}
              onPress={() => (onChange(t), setOpen(false))}
              className={cn('h-10 justify-center px-4', t === value && 'bg-brand-softer')}
            >
              <Text className={cn('text-[14px]', t === value && 'font-semibold')}>{t}</Text>
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

function Contact({ recruiter }: { recruiter: boolean }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [topic, setTopic] = useState(recruiter ? 'Je suis recruteur' : TOPICS[0]);
  const [message, setMessage] = useState('');
  const [focused, setFocused] = useState(false);
  const [sending, setSending] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const nameRef = useRef<TextInputInstance>(null);
  const emailRef = useRef<TextInputInstance>(null);
  const messageRef = useRef<TextInputInstance>(null);
  const submit = async () => {
    const e: Record<string, string> = {};
    if (name.trim().length < 2) e.name = 'Votre nom, pour savoir à qui on répond.';
    if (!EMAIL_RE.test(email)) e.email = 'Cette adresse e-mail a l’air un peu bancale.';
    if (message.trim().length < 10) e.message = 'Quelques mots de plus, s’il vous plaît (10 caractères minimum).';
    setErrors(e);
    // showErrors(): the first field in error takes the focus.
    const first = Object.keys(e)[0];
    if (first) return ({ name: nameRef, email: emailRef, message: messageRef } as const)[first as 'name']?.current?.focus();
    
    setSending(true);
    try {
      const topicMap: Record<string, string> = {
        'Question sur Kenno': 'question',
        'Problème technique': 'bug',
        'Données personnelles': 'data',
        'Je suis recruteur': 'recruiter',
        'Autre': 'other',
      };
      const res = await supportApi.sendTicket({
        name: name.trim(),
        email: email.trim(),
        topic: topicMap[topic] || 'other',
        subject: topic,
        message: message.trim(),
      });
      toast(`Demande envoyée ! Référence : #${res.reference || res.id?.slice(0, 8)}`, 'success');
      setMessage('');
    } catch (err: any) {
      toast(err?.message || 'Erreur lors de l’envoi. Réessayez.', 'error');
    } finally {
      setSending(false);
    }
  };
  const ring = focused ? { boxShadow: `0 0 0 2px ${colors.brand.DEFAULT}` } : errors.message ? { boxShadow: `0 0 0 1px ${colors.danger.DEFAULT}` } : undefined;
  return (
    <>
      <Text className="mt-1 text-[15px] text-muted">Question, bug, idée, données personnelles : un petit message et on revient vers vous.</Text>
      <View className="mt-5 gap-3">
        <Field ref={nameRef} icon="user-round" placeholder="Votre nom" accessibilityLabel="Votre nom" autoComplete="name" value={name} onChangeText={setName} error={errors.name} />
        <Field
          ref={emailRef}
          icon="mail"
          placeholder="Votre adresse e-mail"
          accessibilityLabel="Votre adresse e-mail"
          autoComplete="email"
          keyboardType="email-address"
          autoCapitalize="none"
          value={email}
          onChangeText={setEmail}
          error={errors.email}
        />
        <TopicSelect value={topic} onChange={setTopic} />
        <View>
          <View className="rounded-[14px] bg-field px-4 py-3" style={ring}>
            <TextInput
              ref={messageRef}
              multiline
              maxLength={1500}
              accessibilityLabel="Message"
              placeholder="Dites-nous tout…"
              placeholderTextColor={colors.faint}
              value={message}
              onChangeText={setMessage}
              onFocus={() => setFocused(true)}
              onBlur={() => setFocused(false)}
              className="w-full text-[15px] text-ink"
              // rows="5" at leading-relaxed (15 × 1.625); the inline <textarea> leaves ~5 px of line space under it
              // (measured: 151 px box in the prototype).
              style={[inputStyle(), { height: 5 * 15 * 1.625, marginBottom: 5.125, lineHeight: 15 * 1.625, textAlignVertical: 'top' }]}
            />
          </View>
          <FieldError message={errors.message} />
        </View>
        <Button disabled={sending} left={!sending ? <Icon name="send" size={20} strokeWidth={2.2} /> : undefined} onPress={submit}>
          {sending ? 'Envoi en cours...' : 'Envoyer le message'}
        </Button>
      </View>
    </>
  );
}

const PAGES: Record<InfoPage, { title: string; body: (recruiter: boolean) => ReactNode }> = {
  '/faq': { title: 'Questions fréquentes', body: () => <Faq /> },
  '/confidentialite': { title: 'Politique de confidentialité', body: () => <Confidentialite /> },
  '/conditions': { title: 'Conditions d’utilisation', body: () => <Conditions /> },
  '/contact': { title: 'Nous contacter', body: (recruiter) => <Contact recruiter={recruiter} /> },
};

export function InfosScreen({ page, recruiter = false }: { page: InfoPage; recruiter?: boolean }) {
  const { width } = useWindowDimensions();
  const { md } = useBreakpoint();
  const insets = useSafeAreaInsets();
  const p = PAGES[page];
  // Header: px-5, px-[30px] from 360 px; from 768 px it spans the whole width with a 40 px inset.
  const headerPad = md ? 40 : width >= 360 ? 30 : 20;
  const header = (
    <View className="h-[72px] shrink-0 flex-row items-center justify-between gap-3" style={{ paddingHorizontal: headerPad }}>
      <Pressable accessibilityRole="link" accessibilityLabel="Kenno, connexion" onPress={() => go('/connexion')}>
        <Logo size="sm" />
      </Pressable>
      <Button variant="pill" accessibilityRole="link" className={cn('h-12 shrink-0', width >= 360 ? 'px-7' : 'px-5')} textClassName="text-[15px]" onPress={() => go('/connexion')}>
        Connexion
      </Button>
    </View>
  );
  return (
    <View className="flex-1 bg-canvas" style={{ paddingTop: md ? 0 : insets.top }}>
      {/* Phones: fixed header over an inner scroll; from 768 px the whole page scrolls (header included). */}
      {!md && header}
      <ScrollView className="flex-1" showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        {md && header}
        <View style={{ paddingHorizontal: md ? Math.max(32, (width - 760) / 2) : 30, paddingTop: md ? 24 : 0, paddingBottom: 24 + (md ? 0 : insets.bottom) }}>
          <Text accessibilityRole="header" className={`${typo.display} mt-1 text-[30px]`}>
            {p.title}
          </Text>
          {p.body(recruiter)}
          <PublicFooter current={page} />
        </View>
      </ScrollView>
    </View>
  );
}
