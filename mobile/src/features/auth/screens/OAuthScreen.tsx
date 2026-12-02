/**
 * Écran d’autorisation d’un fournisseur (Google, Apple, LinkedIn) — prototype p48, route /oauth/:provider.
 * « Autoriser et continuer » ouvre la vraie page du fournisseur ; la preuve d’identité obtenue est vérifiée par
 * le serveur, qui crée ou retrouve le compte (adresse vérifiée chez le fournisseur).
 */
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';

import { errorMessage } from '@/shared/api';
import { homeFor, takeReturn } from '@/shared/session';
import { colors, shadows } from '@/shared/theme/tokens';
import { Button, Icon, PROVIDER_SVG, Text, toast, type IconName } from '@/shared/ui';

import { authApi } from '../api';
import { AuthLayout } from '../components/AuthLayout';
import { OAuthCancelled, authorize, useOAuthAvailable } from '../oauth';

type Key = keyof typeof PROVIDER_SVG;
const PROVIDERS: Record<Key, { label: string }> = {
  google: { label: 'Google' },
  apple: { label: 'Apple' },
  linkedin: { label: 'LinkedIn' },
};
const SCOPES: [IconName, string][] = [
  ['user-round', 'Votre nom et votre photo de profil'],
  ['mail', 'Votre adresse e-mail'],
  ['check', 'Vérifier que votre e-mail est confirmé'],
];
const keyOf = (provider?: string): Key => (provider && provider.toLowerCase() in PROVIDERS ? (provider.toLowerCase() as Key) : 'google');

export function OAuthScreen({ provider }: { provider?: string }) {
  const key = keyOf(provider);
  const p = PROVIDERS[key];
  const available = useOAuthAvailable(key);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const start = async () => {
    setBusy(true);
    setError('');
    try {
      const proof = await authorize(key);
      const { user, created } = await authApi.oauth(key, proof);
      toast(created ? 'Compte créé. Bienvenue sur Kenno !' : 'Connexion réussie.', 'success');
      const next = created && user.role === 'candidate' ? '/onboarding/objectif' : takeReturn(homeFor(user));
      router.replace(next as Href);
    } catch (err) {
      if (!(err instanceof OAuthCancelled)) setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthLayout logoPad="pt-3" formTop={40}>
      <View className="mt-8 rounded-[20px] border border-line bg-white p-6" style={{ boxShadow: shadows.card }}>
        <View className="flex-row items-center justify-center gap-4">
          <View className="h-14 w-14 items-center justify-center rounded-[16px] border border-line bg-white">
            <SvgXml xml={PROVIDER_SVG[key]} width={key === 'apple' ? 26 : 28} height={28} />
          </View>
          <Icon name="arrow-right" size={20} color={colors.muted} />
          <View className="h-14 w-14 items-center justify-center rounded-[16px] bg-brand-soft">
            <Text className="font-display text-[20px] font-black">K</Text>
          </View>
        </View>
        <Text accessibilityRole="header" className="mt-5 text-center font-display text-[21px] font-bold leading-tight">
          Continuer avec {p.label}
        </Text>
        <Text className="mt-1.5 text-center text-[13.5px] leading-snug text-muted">
          Kenno souhaite utiliser votre compte {p.label} pour créer ou retrouver votre profil.
        </Text>
        <Text className="mt-5 text-[12px] font-semibold uppercase tracking-wide text-muted">Kenno pourra accéder à</Text>
        <View className="mt-2 gap-2">
          {SCOPES.map(([ic, label]) => (
            <View key={label} className="flex-row items-center gap-2.5">
              <Icon name={ic} size={16} strokeWidth={2.2} color={colors.brand.strong} />
              <Text className="text-[13.5px]">{label}</Text>
            </View>
          ))}
        </View>
        {error ? <Text className={"mt-4 text-[13px] text-danger"}>{error}</Text> : null}
        <Button className="mt-6" onPress={start} disabled={!available || busy}>
          {busy ? 'Connexion…' : 'Autoriser et continuer'}
        </Button>
        <Button variant="outline" className="mt-2.5 h-[48px]" onPress={() => router.replace('/connexion' as Href)}>
          Annuler
        </Button>
        <Text className="mt-4 text-center text-[11.5px] leading-snug text-muted">
          {available
            ? `Vous allez être redirigé vers ${p.label}. Kenno ne voit jamais votre mot de passe ${p.label}.`
            : `La connexion avec ${p.label} n’est pas encore disponible sur cet appareil. Utilisez votre e-mail.`}
        </Text>
      </View>
    </AuthLayout>
  );
}
