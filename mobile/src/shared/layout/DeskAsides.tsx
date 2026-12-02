/**
 * Desktop side columns (≥ 1024 px, request of 24/10/2026 — prototype frontend/js/components/desk.js), passed to
 * AppPage's `aside`: profile sections (profile pages, alerts, tools, settings), help pages + support, notification
 * settings. The offer summary of the application pages is ApplyAside (features/candidature/apply).
 */
import { Image } from 'expo-image';
import { router, usePathname, type Href } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { avatarSource, me } from '@/features/profil/profile';
import { asset } from '@/shared/assets';
import { store } from '@/shared/storage';
import { shadows } from '@/shared/theme/tokens';
import { Icon, Text, cn, type IconName } from '@/shared/ui';

const go = (href: string) => router.push(href as Href);

const PROFILE: [IconName, string, string][] = [
  ['user-round', 'Informations personnelles', '/profil/informations'],
  ['file-text', 'Mon CV', '/profil/cv'],
  ['graduation-cap', 'Formation', '/profil/formation'],
  ['sparkles', 'Compétences', '/profil/competences'],
  ['briefcase-business', 'Expériences', '/profil/experiences'],
  ['mail', 'Lettres de motivation', '/profil/lettres'],
  ['sliders-horizontal', 'Préférences de carrière', '/profil/preferences'],
  ['bell', 'Alertes emploi', '/alertes'],
  ['link', 'Outils connectés', '/outils'],
  ['settings', 'Paramètres', '/parametres'],
];

const HELP: [IconName, string, string][] = [
  ['circle-help', 'Centre d’aide', '/faq'],
  ['message-square-text', 'Nous contacter', '/contact'],
  ['file-text', 'Conditions d’utilisation', '/conditions'],
  ['shield-check', 'Confidentialité', '/confidentialite'],
];

function Card({ children }: { children: ReactNode }) {
  return (
    <View className="rounded-[18px] border border-line bg-white p-3" style={{ boxShadow: shadows.card }}>
      {children}
    </View>
  );
}

function NavList({ items, label }: { items: [IconName, string, string][]; label: string }) {
  const path = usePathname();
  return (
    <View role="navigation" accessibilityLabel={label}>
      {items.map(([ic, text, to]) => {
        const on = path === to || path.startsWith(`${to}/`);
        return (
          <Pressable key={to} accessibilityRole="link" accessibilityState={{ selected: on }} onPress={() => go(to)} className={cn('h-11 flex-row items-center gap-3 rounded-[12px] px-3', on && 'bg-brand-soft')}>
            <Icon name={ic} size={20} strokeWidth={on ? 2.2 : 1.9} />
            <Text className={cn('text-[14px]', on && 'font-semibold')}>{text}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function ProfileAside() {
  const p = me();
  const data = store.get<string>('avatarData', '') || p.avatarUrl || '';
  const displayName = [p.firstName, p.lastName].filter(Boolean).join(' ').trim() || p.email?.split('@')[0] || 'Mon profil';
  return (
    <View>
      <Pressable accessibilityRole="link" onPress={() => go('/profil')} className="mb-3 flex-row items-center gap-3 rounded-[18px] bg-field p-3">
        <Image source={avatarSource()} contentFit="cover" className="rounded-full" style={{ width: 48, height: 48 }} />
        <View className="min-w-0">
          <Text className="font-display text-[16px] font-bold" numberOfLines={1}>
            {displayName}
          </Text>
          <Text className="text-[12.5px] text-muted">Voir mon profil</Text>
        </View>
      </Pressable>
      <Card>
        <NavList items={PROFILE} label="Rubriques du profil" />
      </Card>
    </View>
  );
}

export function HelpAside() {
  return (
    <View>
      <Card>
        <NavList items={HELP} label="Aide" />
      </Card>
      <View className="mt-3 rounded-[18px] bg-brand-softer p-4">
        <View className="flex-row items-center gap-2">
          <Icon name="headset" size={20} />
          <Text className="text-[14px] font-semibold">Besoin d’aide ?</Text>
        </View>
        <Text className="mt-1 text-[12.5px] leading-snug text-muted">Notre équipe répond du lundi au vendredi, de 9 h à 18 h.</Text>
        <Pressable accessibilityRole="link" onPress={() => go('/contact')} className="mt-3 h-10 items-center justify-center rounded-full bg-brand">
          <Text className="text-[13.5px] font-semibold">Écrire au support</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function NotificationsAside() {
  return (
    <View>
      <Card>
        <Text className="px-1 text-[14px] font-semibold">Réglages</Text>
        <Pressable accessibilityRole="link" onPress={() => go('/alertes')} className="mt-1 h-11 flex-row items-center gap-3 rounded-[12px] px-3">
          <Icon name="bell-ring" size={20} strokeWidth={1.9} />
          <Text className="text-[14px]">Alertes emploi</Text>
        </Pressable>
        <Pressable accessibilityRole="link" onPress={() => go('/parametres')} className="h-11 flex-row items-center gap-3 rounded-[12px] px-3">
          <Icon name="settings" size={20} strokeWidth={1.9} />
          <Text className="text-[14px]">Notifications push et e-mail</Text>
        </Pressable>
      </Card>
      <Text className="mt-3 px-1 text-[12.5px] leading-snug text-muted">Vous choisissez ce que Kenno vous envoie, et vous pouvez tout couper à tout moment.</Text>
    </View>
  );
}
