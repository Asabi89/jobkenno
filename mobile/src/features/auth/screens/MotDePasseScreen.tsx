/**
 * Mot de passe oublié — prototype frontend/js/pages/p03-mot-de-passe.js (mockups ecrana/1000391053 → 059, in French):
 *   /mot-de-passe              e-mail → « Envoyer le lien »
 *   /mot-de-passe/envoye       lien envoyé (renvoi possible après 60 s)
 *   /mot-de-passe/nouveau      nouveau mot de passe, 4 règles vérifiées en direct
 *   /mot-de-passe/modifie      mot de passe modifié
 *   /mot-de-passe/lien-expire  lien expiré ou déjà utilisé
 *   /mot-de-passe/erreur       envoi impossible (pas de connexion)
 * Sécurité : la réponse ne dit jamais si un compte existe ; le code reçu par e-mail expire et ne sert qu'une fois.
 * Seule l'adresse saisie est gardée sur l'appareil le temps du parcours, jamais le mot de passe.
 */
import { router, type Href } from 'expo-router';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, TextInput, View, type TextInputInstance } from 'react-native';
import Svg, { Line } from 'react-native-svg';

import { store } from '@/shared/storage';
import { colors } from '@/shared/theme/tokens';
import { Button, DividerLabel, Icon, IconButton, Logo, OutlineField, Text, cn, toast, typo, useBreakpoint, type IconName } from '@/shared/ui';
import { authApi } from '../api';
import { errorMessage, formErrors } from '@/shared/api';
import { homeFor, useSession } from '@/shared/session';

import { AuthLayout, EMAIL_RE } from '../components/AuthLayout';

export type PwdStep = '' | 'envoye' | 'nouveau' | 'modifie' | 'lien-expire' | 'erreur';
type Request = { email: string; at: number; used: boolean };

const LIFETIME = 30 * 60 * 1000;
const WAIT = 60;
const RULES: [string, (p: string) => boolean][] = [
  ['8 caractères minimum', (p) => p.length >= 8],
  ['Une majuscule', (p) => /[A-Z]/.test(p)],
  ['Une minuscule', (p) => /[a-z]/.test(p)],
  ['Un chiffre', (p) => /\d/.test(p)],
];
const BACK: Partial<Record<PwdStep, string>> = { '': '/connexion', envoye: '/mot-de-passe', nouveau: '/connexion', 'lien-expire': '/connexion', erreur: '/mot-de-passe' };
const TONES = { brand: ['#FFF7DB', '#FECE1D'], danger: ['#FDECEC', '#E5484D'], success: ['#EAF7EE', '#16A34A'] } as const;

const request = () => store.get<Request | null>('pwdReset', null);
const linkValid = (r: Request | null) => !!r && !r.used && Date.now() - r.at < LIFETIME;
const go = (href: string, replace = false) => (replace ? router.replace(href as Href) : router.push(href as Href));

/** Line icon in a soft blob with rays (yellow, red or green), as drawn on the mockups. */
function Burst({ icon, tone = 'brand', badge }: { icon?: IconName; tone?: keyof typeof TONES; badge?: 'alert' | 'clock' }) {
  const [soft, strong] = TONES[tone];
  const rays = [[16, 40, 26, 47], [10, 64, 23, 64], [16, 88, 26, 81], [160, 40, 150, 47], [166, 64, 153, 64], [160, 88, 150, 81]];
  return (
    <View accessibilityElementsHidden className="h-[128px] w-[176px] self-center">
      <View className="absolute left-[26px] top-[4px] h-[120px] w-[124px]" style={{ backgroundColor: soft, borderRadius: 60 }} />
      <Svg width={176} height={128} viewBox="0 0 176 128" style={{ position: 'absolute' }}>
        {rays.map(([x1, y1, x2, y2], k) => (
          <Line key={k} x1={x1} y1={y1} x2={x2} y2={y2} stroke={strong} strokeWidth={3} strokeLinecap="round" />
        ))}
      </Svg>
      <View className="absolute inset-0 items-center justify-center">
        {tone === 'success' ? (
          <View className="h-[72px] w-[72px] items-center justify-center rounded-full bg-success">
            <Icon name="check" size={36} strokeWidth={3} color="#fff" />
          </View>
        ) : (
          <Icon name={icon!} size={68} strokeWidth={1.6} />
        )}
      </View>
      {badge === 'alert' && (
        <View className="absolute bottom-[18px] right-[44px] h-9 w-9 items-center justify-center rounded-full bg-danger">
          <Text className="font-display text-[20px] font-black leading-[24px] text-[#fff]">!</Text>
        </View>
      )}
      {badge === 'clock' && (
        <View className="absolute bottom-[14px] right-[42px] h-10 w-10 items-center justify-center rounded-full border-[2.5px] border-ink bg-brand-soft">
          <Icon name="clock-3" size={20} strokeWidth={2.4} />
        </View>
      )}
    </View>
  );
}

function Note({ icon, title, children, className = 'mt-4' }: { icon: IconName; title?: string; children: ReactNode; className?: string }) {
  return (
    <View className={cn('flex-row items-start gap-3.5 rounded-[14px] bg-[#F4F5F8] px-4 py-3.5', className)}>
      <View className="mt-0.5">
        <Icon name={icon} size={24} strokeWidth={1.8} />
      </View>
      <View className="min-w-0 flex-1">
        {title ? <Text className="text-[14px] font-semibold leading-snug">{title}</Text> : null}
        <Text className="text-[13px] leading-snug text-muted">{children}</Text>
      </View>
    </View>
  );
}

const Title = ({ children }: { children: string }) => (
  <Text accessibilityRole="header" className={`${typo.display} mt-5 text-center text-[28px]`}>
    {children}
  </Text>
);
const Lead = ({ children }: { children: ReactNode }) => <Text className="mt-2 text-center text-[15px] leading-snug text-muted">{children}</Text>;
const Or = () => <DividerLabel className="mt-4">OU</DividerLabel>;
const arrow = <Icon name="arrow-right" size={20} strokeWidth={2.4} />;

function Support() {
  return (
    <View className="mt-4 items-center">
      <Text className="text-[13.5px] text-muted">Toujours un souci ?</Text>
      <Text accessibilityRole="link" onPress={() => go('/contact')} className="text-[13.5px] font-semibold text-info">
        Contacter le support
      </Text>
    </View>
  );
}

function Forgot() {
  const [email, setEmail] = useState(() => request()?.email ?? '');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const submit = async () => {
    const value = email.trim();
    if (!EMAIL_RE.test(value)) return setError('Cette adresse e-mail a l’air un peu bancale.');
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return go('/mot-de-passe/erreur');
    setLoading(true);
    try {
      await authApi.forgotPassword(value);
      store.set<Request>('pwdReset', { email: value, at: Date.now(), used: false });
      go('/mot-de-passe/envoye');
    } catch (err) {
      setError(formErrors(err).email ?? errorMessage(err));
    } finally {
      setLoading(false);
    }
  };
  return (
    <>
      <Burst icon="mail-open" />
      <Title>Mot de passe oublié ?</Title>
      <Lead>Saisissez votre adresse e-mail : nous vous enverrons un lien pour réinitialiser votre mot de passe.</Lead>
      <Text className="mb-1.5 mt-6 text-[14px] font-semibold">Adresse e-mail</Text>
      <OutlineField
        icon="mail"
        value={email}
        onChangeText={(v) => (setEmail(v), setError(''))}
        onSubmitEditing={submit}
        placeholder="nom@exemple.com"
        accessibilityLabel="Adresse e-mail"
        autoComplete="email"
        keyboardType="email-address"
        autoCapitalize="none"
        error={error}
      />
      <Button className="mt-5 h-[50px]" right={arrow} onPress={submit} disabled={loading}>
        {loading ? 'Envoi en cours...' : 'Envoyer le lien'}
      </Button>
      <Or />
      <Note icon="shield-check">Pour votre sécurité, le lien expire au bout de 30 minutes.</Note>
      <View className="mt-5 flex-row flex-wrap justify-center">
        <Text className="text-[14px] text-muted">Vous vous en souvenez ? </Text>
        <Text accessibilityRole="link" onPress={() => go('/connexion')} className="text-[14px] font-semibold text-info">
          Se connecter
        </Text>
      </View>
    </>
  );
}

function Sent() {
  const [left, setLeft] = useState(WAIT);
  const [resending, setResending] = useState(false);
  const r = request();
  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);

  const handleResend = async () => {
    if (left > 0 || resending || !r?.email) return;
    setResending(true);
    try {
      await authApi.forgotPassword(r.email);
      store.set<Request>('pwdReset', { ...r, at: Date.now(), used: false });
      toast('Un nouvel e-mail a été envoyé avec succès.', 'success');
      setLeft(WAIT);
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setResending(false);
    }
  };

  return (
    <>
      <Burst icon="mail" badge="clock" />
      <Title>Lien envoyé</Title>
      <Lead>
        Si un compte existe avec l’adresse <Text className="text-[15px] font-semibold leading-snug text-ink">{r?.email}</Text>, nous venons d’envoyer un lien de réinitialisation. Il expire dans 30 minutes.
      </Lead>
      <Note icon="mail" title="Consultez vos e-mails">
        Ouvrez l’e-mail et saisissez le code reçu pour choisir un nouveau mot de passe. Pensez à regarder dans les spams.
      </Note>
      <View className="mt-3 flex-row items-center gap-3.5 rounded-[14px] bg-[#F4F5F8] px-4 py-3.5">
        <Icon name="clock-3" size={24} strokeWidth={1.8} />
        <View>
          <Text className="text-[14px] font-semibold">Nouvel envoi possible dans</Text>
          <Text className="font-display text-[24px] font-bold" style={{ fontVariant: ['tabular-nums'] }}>
            00 : {String(Math.max(left, 0)).padStart(2, '0')}
          </Text>
        </View>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: left > 0 || resending }}
        disabled={left > 0 || resending}
        onPress={handleResend}
        className={cn('mt-4 h-[50px] items-center justify-center rounded-full', left > 0 || resending ? 'bg-field' : 'bg-brand')}
      >
        <Text className={cn('text-[16px] font-semibold', left > 0 || resending ? 'text-faint' : 'text-ink')}>
          {resending ? 'Envoi...' : 'Renvoyer le lien'}
        </Text>
      </Pressable>
      <Button className="mt-4 h-[50px]" onPress={() => go('/mot-de-passe/nouveau')}>
        Saisir mon code et nouveau mot de passe
      </Button>
      <Or />
      <Button variant="outline" className="mt-2 h-[50px]" right={arrow} onPress={() => go('/connexion')}>
        Retour à la connexion
      </Button>
      <Support />
    </>
  );
}

function PasswordField({ label, value, onChange, error, inputRef, onSubmit }: { label: string; value: string; onChange: (v: string) => void; error?: string; inputRef?: React.Ref<TextInputInstance>; onSubmit?: () => void }) {
  const [shown, setShown] = useState(false);
  return (
    <>
      <Text className="mb-1.5 text-[14px] font-semibold">{label}</Text>
      <OutlineField
        ref={inputRef}
        icon="lock-keyhole"
        value={value}
        onChangeText={onChange}
        onSubmitEditing={onSubmit}
        secureTextEntry={!shown}
        accessibilityLabel={label}
        autoComplete="new-password"
        textContentType="newPassword"
        autoCapitalize="none"
        error={error}
        // Room for the eye, laid over the field's right end (OutlineField has no right slot).
        className="pr-11"
      />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={shown ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
        onPress={() => setShown(!shown)}
        className="absolute right-3 h-[46px] w-9 items-center justify-center"
        style={{ top: 26 }}
      >
        <Icon name={shown ? 'eye-off' : 'eye'} size={20} strokeWidth={1.9} />
      </Pressable>
    </>
  );
}

function NewPassword() {
  const r = request();
  const [code, setCode] = useState('');
  const [pwd, setPwd] = useState('');
  const [confirm, setConfirm] = useState('');
  const [errors, setErrors] = useState<{ code?: string; password?: string; confirm?: string; form?: string }>({});
  const [loading, setLoading] = useState(false);
  const confirmRef = useRef<TextInputInstance>(null);

  const submit = async () => {
    const e: typeof errors = {};
    if (!code.trim() || code.trim().length !== 6) e.code = 'Saisissez le code à 6 chiffres reçu par e-mail.';
    if (!RULES.every(([, test]) => test(pwd))) e.password = 'Le mot de passe ne respecte pas encore toutes les règles.';
    else if (confirm !== pwd) e.confirm = 'Les deux mots de passe ne se ressemblent pas.';
    setErrors(e);
    if (e.confirm) confirmRef.current?.focus();
    if (e.code || e.password || e.confirm) return;

    const email = r?.email || '';
    if (!email) {
      setErrors({ form: 'Adresse e-mail introuvable. Veuillez recommencer.' });
      return;
    }

    setLoading(true);
    try {
      // Le serveur ouvre directement la session (toutes les autres sessions du compte sont fermées).
      await authApi.resetPassword(email, code.trim(), pwd);
      store.set<Request>('pwdReset', { ...(request() as Request), used: true });
      go('/mot-de-passe/modifie', true);
    } catch (err) {
      const fields = formErrors(err);
      setErrors({ code: fields.code, password: fields.new_password, form: fields.form ?? fields.email });
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Burst icon="lock-keyhole" />
      <Title>Nouveau mot de passe</Title>
      <Lead>Saisissez le code reçu par e-mail et choisissez votre nouveau mot de passe.</Lead>
      {errors.form ? (
        <View className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3">
          <Text className="text-[13px] font-medium text-red-700">{errors.form}</Text>
        </View>
      ) : null}
      <View className="mt-4">
        <Text className="mb-1.5 text-[14px] font-semibold">Code de réinitialisation</Text>
        <OutlineField
          icon="shield-check"
          value={code}
          onChangeText={(v) => (setCode(v), setErrors((prev) => ({ ...prev, code: undefined, form: undefined })))}
          placeholder="Code à 6 chiffres (ex. 123456)"
          accessibilityLabel="Code de réinitialisation"
          keyboardType="number-pad"
          maxLength={6}
          error={errors.code}
        />
      </View>
      <View className="mt-3">
        <PasswordField label="Nouveau mot de passe" value={pwd} onChange={(v) => (setPwd(v), setErrors((prev) => ({ ...prev, password: undefined, form: undefined })))} onSubmit={() => confirmRef.current?.focus()} />
      </View>
      <View accessibilityLiveRegion="polite" className="mt-3 gap-2 pl-1">
        {RULES.map(([label, test]) => {
          const ok = test(pwd);
          return (
            <View key={label} className="flex-row items-center gap-2.5">
              <View className={cn('h-5 w-5 items-center justify-center rounded-full', ok ? 'bg-success' : 'border-[1.5px] border-[#C9CED6]')}>{ok && <Icon name="check" size={12} strokeWidth={3.4} color="#fff" />}</View>
              <Text className={cn('text-[13.5px]', ok ? 'text-ink' : 'text-muted')}>{label}</Text>
            </View>
          );
        })}
      </View>
      {errors.password ? <Text className={typo.error}>{errors.password}</Text> : null}
      <View className="mt-4">
        <PasswordField label="Confirmer le mot de passe" inputRef={confirmRef} value={confirm} onChange={(v) => (setConfirm(v), setErrors((prev) => ({ ...prev, confirm: undefined, form: undefined })))} error={errors.confirm} onSubmit={submit} />
      </View>
      <Button className="mt-6 h-[50px]" right={arrow} onPress={submit} disabled={loading}>
        {loading ? 'Modification en cours...' : 'Réinitialiser le mot de passe'}
      </Button>
    </>
  );
}

function Done() {
  const session = useSession();
  return (
    <>
      <Burst tone="success" />
      <Title>Mot de passe modifié</Title>
      <Lead>Votre mot de passe a bien été réinitialisé et vous êtes connecté. Vos autres appareils ont été déconnectés.</Lead>
      <Button className="mt-6 h-[50px]" right={arrow} onPress={() => go(session.data ? homeFor(session.data) : '/connexion', true)}>
        {session.data ? 'Continuer' : 'Se connecter'}
      </Button>
      <Note icon="shield-check" title="Votre compte est protégé">
        Si vous n’êtes pas à l’origine de ce changement,{' '}
        <Text accessibilityRole="link" onPress={() => go('/contact')} className="text-[13px] font-semibold text-info">
          contactez le support
        </Text>{' '}
        immédiatement.
      </Note>
    </>
  );
}

function Expired() {
  return (
    <>
      <Burst icon="file-text" tone="danger" badge="alert" />
      <Title>Ce lien n’est plus valide</Title>
      <Lead>Le lien de réinitialisation a expiré ou a déjà été utilisé.</Lead>
      <Button className="mt-6 h-[50px]" right={arrow} onPress={() => go('/mot-de-passe', true)}>
        Demander un nouveau lien
      </Button>
      <Or />
      <Button variant="outline" className="mt-4 h-[50px]" onPress={() => go('/connexion', true)}>
        Retour à la connexion
      </Button>
      <Note icon="shield-check" title="Pour votre sécurité">
        Les liens de réinitialisation sont valables 30 minutes et ne servent qu’une fois.
      </Note>
    </>
  );
}

function Failed() {
  return (
    <>
      <Burst icon="mail" tone="danger" badge="alert" />
      <Title>Nous n’avons pas pu envoyer le lien</Title>
      <Lead>Un problème de connexion nous a empêchés d’envoyer l’e-mail. Réessayez dans un instant.</Lead>
      <Note icon="mail" title="Pour votre sécurité">
        Nous n’indiquons jamais si un compte existe avec une adresse e-mail.
      </Note>
      <Button className="mt-5 h-[50px]" right={arrow} onPress={() => go('/mot-de-passe', true)}>
        Réessayer
      </Button>
      <Or />
      <Button variant="outline" className="mt-4 h-[50px]" onPress={() => go('/connexion', true)}>
        Retour à la connexion
      </Button>
      <Support />
    </>
  );
}

const BODIES: Record<PwdStep, () => ReactNode> = { '': Forgot, envoye: Sent, nouveau: NewPassword, modifie: Done, 'lien-expire': Expired, erreur: Failed };

export function MotDePasseScreen({ step: raw = '' }: { step?: string }) {
  const { md } = useBreakpoint();
  const step: PwdStep = raw in BODIES ? (raw as PwdStep) : '';
  // Guards: no request → back to the form; an expired or used link → « lien expiré ».
  const redirect = step === 'envoye' && !request() ? '/mot-de-passe' : step === 'nouveau' && !linkValid(request()) ? '/mot-de-passe/lien-expire' : '';
  useEffect(() => {
    if (redirect) go(redirect, true);
  }, [redirect]);
  const back = BACK[step];
  const Body = BODIES[step];
  const head = (
    <View className="h-10 flex-row items-center justify-between">
      {back ? (
        <IconButton className="-ml-2.5" accessibilityLabel="Retour" onPress={() => (router.canGoBack() ? router.back() : go(back, true))}>
          <Icon name="arrow-left" size={24} strokeWidth={2.2} />
        </IconButton>
      ) : (
        <View className="w-10" />
      )}
      {!md && <Logo size="md" />}
      {!md && <View className="w-10" />}
    </View>
  );
  return (
    <AuthLayout logoPad="" formTop={40} head={head}>
      <View className="mt-4">{redirect ? null : <Body />}</View>
    </AuthLayout>
  );
}
