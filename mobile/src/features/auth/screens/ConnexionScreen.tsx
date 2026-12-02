/** Mockup #6 — Connexion (prototype frontend/js/pages/p06-connexion.js). */
import { Image } from 'expo-image';
import { router, type Href } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, View, type TextInputInstance } from 'react-native';

import { asset } from '@/shared/assets';
import { formErrors } from '@/shared/api';
import { homeFor, takeReturn } from '@/shared/session';
import { Button, Checkbox, DividerLabel, Field, Label, SocialButtons, Text, typo, useBreakpoint } from '@/shared/ui';

import { AuthLayout, EMAIL_RE, focusFirst } from '../components/AuthLayout';
import { authApi } from '../api';

export function ConnexionScreen() {
  const { md } = useBreakpoint();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const emailRef = useRef<TextInputInstance>(null);
  const passwordRef = useRef<TextInputInstance>(null);

  const submit = async () => {
    const e: Record<string, string> = {};
    if (!EMAIL_RE.test(email)) e.email = 'Cette adresse e-mail a l’air un peu bancale.';
    if (!password) e.password = 'Le mot de passe, on en a besoin aussi.';
    setErrors(e);
    if (!focusFirst(e, { email: emailRef, password: passwordRef })) return;

    setLoading(true);
    try {
      const user = await authApi.login(email.trim(), password, remember);
      router.replace((user.email_verified ? takeReturn(homeFor(user)) : '/verification') as Href);
    } catch (err) {
      const fields = formErrors(err);
      setErrors(fields);
      focusFirst(fields, { email: emailRef, password: passwordRef });
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthLayout logoPad="pt-3" formTop={64}>
      {!md && <Image source={asset('assets/illu/login.png')} contentFit="contain" accessibilityElementsHidden className="mx-auto mt-2 h-[205px] w-full" />}
      <Text accessibilityRole="header" className={`${typo.display} mt-5 text-[40px]`}>
        Bon retour !
      </Text>
      <Text className="mt-1 text-[16.5px] text-muted">Vos offres vous attendent (sans râler).</Text>
      <Label className="mt-6">Adresse e-mail</Label>
      <Field
        ref={emailRef}
        icon="mail"
        height={46}
        placeholder="Entrez votre e-mail"
        accessibilityLabel="Adresse e-mail"
        autoComplete="email"
        keyboardType="email-address"
        autoCapitalize="none"
        value={email}
        onChangeText={setEmail}
        onSubmitEditing={() => passwordRef.current?.focus()}
        error={errors.email}
      />
      {/* A bit more room between the two fields on phones (product choice; the prototype has mt-4). */}
      <Label className={md ? 'mt-4' : 'mt-5'}>Mot de passe</Label>
      <Field
        ref={passwordRef}
        icon="lock-keyhole"
        height={46}
        reveal
        placeholder="Entrez votre mot de passe"
        accessibilityLabel="Mot de passe"
        autoComplete="current-password"
        value={password}
        onChangeText={setPassword}
        onSubmitEditing={submit}
        error={errors.password}
      />
      {/* On narrow Android screens the two items may not fit side by side: they wrap instead of running off. */}
      <View className="mt-4 flex-row flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: remember }} onPress={() => setRemember(!remember)} className="flex-row items-center gap-2.5">
          <Checkbox on={remember} />
          <Text className="text-[14px]">Se souvenir de moi</Text>
        </Pressable>
        <Text accessibilityRole="button" onPress={() => router.push('/mot-de-passe' as Href)} className={`text-[14px] ${typo.link}`}>
          Mot de passe oublié ?
        </Text>
      </View>
      {errors.form && (
        <View className="mt-4 rounded-[12px] border border-red-200 bg-red-50 p-3">
          <Text className="text-[14px] text-red-600">{errors.form}</Text>
        </View>
      )}
      <Button className="mt-6" onPress={submit} disabled={loading}>
        {loading ? 'Connexion en cours...' : 'Se connecter'}
      </Button>
      <DividerLabel className="mt-4">Ou continuer avec</DividerLabel>
      <View className="mt-3">
        <SocialButtons onPress={(provider) => router.push(`/oauth/${provider.toLowerCase()}` as Href)} />
      </View>
      <Text className="mt-5 text-center text-[14px] text-muted">
        Pas encore de compte ?{' '}
        <Text accessibilityRole="link" onPress={() => router.push('/inscription' as Href)} className={`text-[14px] ${typo.link}`}>
          S’inscrire
        </Text>
      </Text>
    </AuthLayout>
  );
}
