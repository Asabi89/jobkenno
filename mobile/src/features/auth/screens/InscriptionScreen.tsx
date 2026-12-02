/** Mockup #5 — Créer un compte (prototype frontend/js/pages/p05-inscription.js). */
import { Image } from 'expo-image';
import { router, type Href } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, View, type TextInputInstance } from 'react-native';

import { asset } from '@/shared/assets';
import { formErrors } from '@/shared/api';
import { Button, Checkbox, DividerLabel, Field, FieldError, SocialButtons, Text, typo, useBreakpoint } from '@/shared/ui';

import { AuthLayout, EMAIL_RE, focusFirst } from '../components/AuthLayout';
import { authApi } from '../api';

const go = (href: string) => router.push(href as Href);

export function InscriptionScreen() {
  const { md } = useBreakpoint();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [terms, setTerms] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const nameRef = useRef<TextInputInstance>(null);
  const emailRef = useRef<TextInputInstance>(null);
  const passwordRef = useRef<TextInputInstance>(null);
  const confirmRef = useRef<TextInputInstance>(null);

  const refs = { name: nameRef, first_name: nameRef, email: emailRef, password: passwordRef, confirm: confirmRef };

  const submit = async () => {
    const e: Record<string, string> = {};
    if (name.trim().length < 2) e.name = 'Votre nom, s’il vous plaît (on aime savoir à qui on parle).';
    if (!EMAIL_RE.test(email)) e.email = 'Cette adresse e-mail a l’air un peu bancale.';
    if (password.length < 8) e.password = '8 caractères minimum. « 1234 », c’est non.';
    else if (confirm !== password) e.confirm = 'Les deux mots de passe ne se ressemblent pas.';
    if (!terms) e.terms = 'Il faut accepter les conditions pour continuer.';
    setErrors(e);
    if (!focusFirst(e, refs)) return;

    setLoading(true);
    const [first, ...rest] = name.trim().split(/\s+/);
    try {
      await authApi.register({
        email: email.trim(),
        password,
        first_name: first,
        last_name: rest.join(' '),
        role: 'candidate',
        accept_terms: true,
      });
      // Le code de vérification vient d'être envoyé par e-mail.
      router.replace('/verification' as Href);
    } catch (err) {
      const fields = formErrors(err);
      if (fields.accept_terms) fields.terms = fields.accept_terms;
      setErrors(fields);
      focusFirst(fields, refs);
    } finally {
      setLoading(false);
    }
  };

  const field = { height: 42 } as const;
  return (
    <AuthLayout logoPad="pt-2" formTop={40}>
      {!md && <Image source={asset('assets/illu/signup.png')} contentFit="contain" contentPosition="bottom" accessibilityElementsHidden className="mx-auto mt-1 h-[160px] w-full" />}
      <Text accessibilityRole="header" className={`${typo.display} mt-3 text-[31px]`}>
        Créer votre compte
      </Text>
      <Text className="mt-1 text-[15px] text-muted">Rejoignez Kenno, votre futur job vous attend.</Text>
      {/* Fields a bit further apart on phones (product choice; the prototype has space-y-2). */}
      <View className={md ? 'mt-4 gap-2' : 'mt-4 gap-3'}>
        <Field {...field} ref={nameRef} icon="user-round" placeholder="Nom complet" accessibilityLabel="Nom complet" autoComplete="name" value={name} onChangeText={setName} error={errors.name} />
        <Field
          {...field}
          ref={emailRef}
          icon="mail"
          placeholder="Adresse e-mail"
          accessibilityLabel="Adresse e-mail"
          autoComplete="email"
          keyboardType="email-address"
          autoCapitalize="none"
          value={email}
          onChangeText={setEmail}
          error={errors.email}
        />
        <Field
          {...field}
          ref={passwordRef}
          icon="lock-keyhole"
          reveal
          placeholder="Créer un mot de passe"
          accessibilityLabel="Créer un mot de passe"
          autoComplete="new-password"
          value={password}
          onChangeText={setPassword}
          error={errors.password}
        />
        <Field
          {...field}
          ref={confirmRef}
          icon="lock-keyhole"
          reveal
          placeholder="Confirmer le mot de passe"
          accessibilityLabel="Confirmer le mot de passe"
          autoComplete="new-password"
          value={confirm}
          onChangeText={setConfirm}
          error={errors.confirm}
        />
      </View>
      <View className="mt-4">
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: terms }} onPress={() => setTerms(!terms)} className="flex-row items-start gap-3">
          <View className="mt-px">
            <Checkbox on={terms} />
          </View>
          <Text className="text-[14px] leading-snug">
            J’accepte les{' '}
            <Text accessibilityRole="link" onPress={() => go('/conditions')} className={`text-[14px] leading-snug ${typo.link}`}>
              Conditions d’utilisation
            </Text>{' '}
            et la{' '}
            <Text accessibilityRole="link" onPress={() => go('/confidentialite')} className={`text-[14px] leading-snug ${typo.link}`}>
              Politique de confidentialité
            </Text>
            .
          </Text>
        </Pressable>
        <FieldError message={errors.terms} />
      </View>
      {errors.form ? (
        <View className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3">
          <Text className="text-[13px] font-medium text-red-700">{errors.form}</Text>
        </View>
      ) : null}
      <Button className="mt-4 h-[46px]" onPress={submit} disabled={loading}>
        {loading ? 'Création du compte...' : 'Créer mon compte'}
      </Button>
      <DividerLabel className="mt-3">Ou continuer avec</DividerLabel>
      <View className="mt-3">
        <SocialButtons onPress={(provider) => router.push(`/oauth/${provider.toLowerCase()}` as Href)} />
      </View>
      <Text className="mt-5 text-center text-[14px] text-muted">
        Déjà un compte ?{' '}
        <Text accessibilityRole="link" onPress={() => go('/connexion')} className={`text-[14px] ${typo.link}`}>
          Se connecter
        </Text>
      </Text>
    </AuthLayout>
  );
}
