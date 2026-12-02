/**
 * Vérification de l’adresse e-mail (prototype p42) : code à 6 chiffres envoyé par le serveur à l’inscription
 * (expiration, essais limités), « Renvoyer le code » après 30 s, « Modifier l’adresse e-mail » (faute de frappe :
 * l’adresse est remplacée et un nouveau code part à la bonne adresse). Ensuite : onboarding (candidat) ou
 * Kenno Recruit (recruteur).
 */
import { router, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, TextInput, View, type TextInputInstance } from 'react-native';

import { errorMessage, formErrors } from '@/shared/api';
import { homeFor, useSession } from '@/shared/session';
import { colors } from '@/shared/theme/tokens';
import { Button, Field, Icon, IconButton, Logo, Text, cn, inputStyle, toast, typo, useBreakpoint } from '@/shared/ui';

import { authApi } from '../api';
import { AuthLayout, EMAIL_RE } from '../components/AuthLayout';

const LENGTH = 6;
const WAIT = 30;

export function VerificationScreen() {
  const { md } = useBreakpoint();
  const session = useSession();
  const email = session.data?.email ?? '';
  const [editing, setEditing] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [emailError, setEmailError] = useState('');
  const [digits, setDigits] = useState<string[]>(() => Array(LENGTH).fill(''));
  const [focus, setFocus] = useState(0);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [left, setLeft] = useState(WAIT);
  const boxes = useRef<(TextInputInstance | null)[]>([]);
  const verifyingRef = useRef(false);

  // Sans session (lien ouvert hors inscription) : retour à l’inscription ; déjà vérifiée : on continue vers l'onboarding ou l'accueil.
  useEffect(() => {
    if (verifyingRef.current) return;
    if (session.isError || (!session.isLoading && !session.data)) router.replace('/inscription' as Href);
    else if (session.data?.email_verified) router.replace(homeFor(session.data) as Href);
  }, [session.isError, session.isLoading, session.data]);

  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);

  const verify = async (code: string[]) => {
    const raw = code.join('');
    if (raw.length < LENGTH) {
      setError(`Saisissez les ${LENGTH} chiffres du code.`);
      boxes.current[code.findIndex((d) => !d)]?.focus();
      return;
    }
    verifyingRef.current = true;
    setLoading(true);
    setError('');
    try {
      const user = await authApi.verifyEmail(raw);
      toast('Adresse vérifiée. Bienvenue sur Kenno !', 'success');
      router.replace((user.role === 'candidate' ? '/onboarding/objectif' : homeFor(user)) as Href);
    } catch (err) {
      verifyingRef.current = false;
      setError(formErrors(err).code ?? errorMessage(err));
      setDigits(Array(LENGTH).fill(''));
      boxes.current[0]?.focus();
    } finally {
      setLoading(false);
    }
  };

  const resend = async () => {
    if (left > 0 || resending) return;
    setResending(true);
    try {
      await authApi.resendVerification();
      toast('Nouveau code envoyé.', 'success');
      setLeft(WAIT);
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setResending(false);
    }
  };

  const changeEmail = async () => {
    if (!EMAIL_RE.test(newEmail.trim())) {
      setEmailError('Cette adresse e-mail a l’air un peu bancale.');
      return;
    }
    setResending(true);
    try {
      await authApi.changeEmail(newEmail.trim());
      setEditing(false);
      setEmailError('');
      setDigits(Array(LENGTH).fill(''));
      setLeft(WAIT);
      toast('Adresse modifiée : un nouveau code vient de partir.', 'success');
    } catch (err) {
      setEmailError(formErrors(err).email ?? errorMessage(err));
    } finally {
      setResending(false);
    }
  };

  /** Typed or pasted text in box `i`: its digits fill the boxes from there. */
  const type = (i: number, text: string) => {
    const typed = text.replace(/\D/g, '');
    const next = [...digits];
    if (!typed) next[i] = '';
    [...typed].slice(0, LENGTH - i).forEach((d, k) => (next[i + k] = d));
    setDigits(next);
    setError('');
    if (typed) boxes.current[Math.min(i + typed.length, LENGTH - 1)]?.focus();
    if (typed && next.every(Boolean)) verify(next);
  };

  const head = (
    <View className="flex-row items-center justify-between">
      <IconButton className="-ml-2.5" accessibilityLabel="Retour" onPress={() => (router.canGoBack() ? router.back() : router.replace('/inscription' as Href))}>
        <Icon name="arrow-left" size={24} strokeWidth={2.2} />
      </IconButton>
      {!md && <Logo size="md" />}
      {!md && <View className="w-10" />}
    </View>
  );

  return (
    <AuthLayout logoPad="" formTop={40} head={head}>
      <View className="mt-5 h-[72px] w-[72px] items-center justify-center rounded-full bg-brand-soft">
        <Icon name="mail-check" size={36} strokeWidth={1.8} />
      </View>
      <Text accessibilityRole="header" className={`${typo.display} mt-4 text-[31px]`}>
        Vérifiez votre e-mail
      </Text>
      <Text className="mt-1 text-[15px] leading-snug text-muted">
        Nous avons envoyé un code à {LENGTH} chiffres à <Text className="text-[15px] font-semibold leading-snug text-ink">{email}</Text>.
      </Text>
      <View accessibilityLabel="Code de vérification" className="mt-5 flex-row gap-2">
        {digits.map((d, i) => (
          <TextInput
            key={i}
            ref={(r) => {
              boxes.current[i] = r;
            }}
            value={d}
            // A box that already holds a digit gets 2 characters when one is typed: keep the new one. Longer = a paste.
            onChangeText={(t) => type(i, t.length === 2 && d ? (t[0] === d ? t[1] : t[0]) : t)}
            onKeyPress={(e) => {
              if (e.nativeEvent.key === 'Backspace' && !d && i > 0) {
                const next = [...digits];
                next[i - 1] = '';
                setDigits(next);
                boxes.current[i - 1]?.focus();
              }
            }}
            onFocus={() => setFocus(i)}
            autoFocus={i === 0}
            keyboardType="number-pad"
            textContentType={i === 0 ? 'oneTimeCode' : 'none'}
            autoComplete={i === 0 ? 'one-time-code' : 'off'}
            accessibilityLabel={`Chiffre ${i + 1}`}
            selectTextOnFocus
            className="h-14 min-w-0 flex-1 rounded-[12px] border bg-white text-center font-display text-[22px] font-bold text-ink"
            style={[
              inputStyle(),
              // No browser focus outline: the yellow border + ring is the focus mark (focus:border-brand focus:ring-2).
              { outlineWidth: 0, borderColor: error ? colors.danger.DEFAULT : focus === i ? colors.brand.DEFAULT : colors.line },
              focus === i ? { boxShadow: `0 0 0 2px ${colors.brand.DEFAULT}` } : null,
            ]}
          />
        ))}
      </View>
      {error ? <Text className={typo.error}>{error}</Text> : null}
      <Button className="mt-5 h-[46px]" onPress={() => verify(digits)} disabled={loading}>
        {loading ? 'Vérification...' : 'Vérifier mon adresse'}
      </Button>
      <View className="mt-4 flex-row flex-wrap justify-center">
        <Text className="text-[14px] text-muted">Rien reçu ? </Text>
        <Pressable
          accessibilityRole="button"
          disabled={left > 0 || resending}
          onPress={resend}
        >
          <Text className={cn('text-[14px]', left > 0 || resending ? 'text-muted' : 'font-semibold text-brand-strong')}>
            {resending ? 'Envoi...' : left > 0 ? `Renvoyer dans 0:${String(left).padStart(2, '0')}` : 'Renvoyer le code'}
          </Text>
        </Pressable>
      </View>
      {editing ? (
        <View className="mt-4 gap-2">
          <Field icon="mail" height={46} placeholder="Nouvelle adresse e-mail" accessibilityLabel="Nouvelle adresse e-mail" autoComplete="email" keyboardType="email-address" autoCapitalize="none" value={newEmail} onChangeText={setNewEmail} onSubmitEditing={changeEmail} error={emailError} />
          <Button variant="pill" onPress={changeEmail} disabled={resending}>
            {resending ? 'Envoi...' : 'Envoyer le code à cette adresse'}
          </Button>
        </View>
      ) : (
        <Pressable accessibilityRole="button" onPress={() => (setNewEmail(email), setEditing(true))} className="mt-2 self-center">
          <Text className="text-[14px] font-semibold text-brand-strong">Modifier l’adresse e-mail</Text>
        </Pressable>
      )}
    </AuthLayout>
  );
}
