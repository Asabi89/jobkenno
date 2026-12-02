/** Notifications réelles synchronisées avec le backend Django REST Framework (/api/notifications/). */
import { router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, View } from 'react-native';

import { AppPage, NotificationsAside, useAppColumns } from '@/shared/layout';
import { store } from '@/shared/storage';
import { backgroundSync } from '@/shared/sync';
import { colors } from '@/shared/theme/tokens';
import { Breadcrumb, Icon, IconButton, TabBar, Text, cn, typo, useBreakpoint, type IconName } from '@/shared/ui';

import { notificationsApi, type BackendNotification } from '../notificationsApi';

type Item = {
  id: string;
  day: string;
  type: string;
  logo?: string;
  ic?: IconName;
  tint?: string;
  color?: string;
  title: string;
  text: string;
  when: string;
  badge?: [string, string, string];
  to: string;
  unread?: boolean;
};

function formatDay(dateStr: string): string {
  try {
    const d = new Date(dateStr);
    const now = new Date();
    if (d.toDateString() === now.toDateString()) return 'Aujourd’hui';
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    if (d.toDateString() === yesterday.toDateString()) return 'Hier';
    const diffDays = Math.floor((now.getTime() - d.getTime()) / (1000 * 3600 * 24));
    if (diffDays <= 7) return 'Cette semaine';
    return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  } catch {
    return 'Plus tôt';
  }
}

function formatWhen(dateStr: string): string {
  try {
    const d = new Date(dateStr);
    const now = new Date();
    const diffHours = Math.floor((now.getTime() - d.getTime()) / (1000 * 3600));
    if (diffHours < 1) {
      const diffMins = Math.max(1, Math.floor((now.getTime() - d.getTime()) / (1000 * 60)));
      return `Il y a ${diffMins} min`;
    }
    if (diffHours < 24) return `Il y a ${diffHours} h`;
    return formatDay(dateStr);
  } catch {
    return 'Récemment';
  }
}

function mapBackendNotif(b: BackendNotification): Item {
  const t = (b.type || 'SYSTEM').toUpperCase();
  let type = 'systeme';
  let ic: IconName = 'bell';
  let tint = '#F2F3F5';
  let color = '#4B5563';
  let badge: [string, string, string] | undefined = undefined;

  if (t === 'APPLICATION') {
    type = 'candidatures';
    ic = 'file-text';
    tint = '#E4F7EA';
    color = '#16A34A';
    badge = ['Candidature', colors.success.soft, colors.success.DEFAULT];
  } else if (t === 'INTERVIEW') {
    type = 'candidatures';
    ic = 'calendar';
    tint = '#FFF4CC';
    color = '#B7791F';
    badge = ['Entretien', colors.brand.soft, '#B7791F'];
  } else if (t === 'MESSAGE') {
    type = 'systeme';
    ic = 'message-square-text';
    tint = '#E8F0FE';
    color = '#2F6FE4';
    badge = ['Message', colors.info.soft, colors.info.DEFAULT];
  } else if (t === 'OFFER') {
    type = 'offres';
    ic = 'briefcase';
    tint = '#F0EAFD';
    color = '#7C4DDB';
    badge = ['Nouvelle offre', colors.brand.soft, colors.brand.strong];
  } else if (t === 'ALERT') {
    type = 'alertes';
    ic = 'megaphone';
    tint = '#FFF4CC';
    color = '#B7791F';
    badge = ['Alerte', colors.brand.soft, '#B7791F'];
  } else if (t === 'TIP') {
    type = 'systeme';
    ic = 'sparkles';
    tint = '#FFF4CC';
    color = '#B7791F';
    badge = ['Conseil', colors.brand.soft, '#B7791F'];
  }

  return {
    id: String(b.id),
    day: formatDay(b.created_at),
    type,
    ic,
    tint,
    color,
    title: b.title,
    text: b.text,
    when: formatWhen(b.created_at),
    badge,
    to: b.link || '/candidatures',
    unread: !b.read,
  };
}

const FILTERS: [string, string, IconName][] = [
  ['toutes', 'Toutes', 'bell'],
  ['offres', 'Offres', 'briefcase'],
  ['candidatures', 'Candidatures', 'file-text'],
  ['alertes', 'Alertes', 'megaphone'],
  ['systeme', 'Système', 'star'],
];

const go = (href: string) => router.push(href as Href);

export function NotificationsScreen() {
  const { md, head } = useAppColumns('narrow');
  const { lg } = useBreakpoint();
  const [filter, setFilter] = useState(() => store.get('notifFilter', 'toutes'));
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchNotifs = async () => {
    try {
      const backendNotifs = await notificationsApi.getNotifications();
      setItems(backendNotifs.map(mapBackendNotif));
    } catch {
      // offline / non connecté
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    // Différé en microtâche : aucun setState synchrone dans le corps de l'effet (react-hooks/set-state-in-effect).
    Promise.resolve().then(() => {
      if (active) void fetchNotifs();
    });
    return () => {
      active = false;
    };
  }, []);

  const unreadCount = items.filter((n) => n.unread).length;
  const filtered = items.filter((n) => filter === 'toutes' || n.type === filter);

  const open = (n: Item) => {
    void backgroundSync(notificationsApi.markAsRead([n.id]), 'Notification lue');
    setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, unread: false } : x)));
    go(n.to);
  };

  const markAllRead = () => {
    void backgroundSync(notificationsApi.markAsRead(), 'Notifications lues');
    setItems((prev) => prev.map((x) => ({ ...x, unread: false })));
  };

  const back = () => (router.canGoBack() ? router.back() : router.replace('/profil' as Href));

  return (
    <AppPage
      width="narrow"
      header={
        lg ? (
          <View style={{ paddingHorizontal: head }}>
            <Breadcrumb crumbs={[['Accueil', '/accueil'], ['Notifications']]} />
          </View>
        ) : undefined
      }
      aside={<NotificationsAside />}
      tabBar={<TabBar active="profil" />}
      phonePad={0}
      pb={20}
    >
      <View className={cn('flex-row items-center justify-between px-3 pt-2', lg && 'hidden')}>
        <IconButton accessibilityLabel="Retour" onPress={back}>
          <Icon name="chevron-left" size={24} strokeWidth={2.2} />
        </IconButton>
        <IconButton soft accessibilityLabel="Réglages des alertes" onPress={() => go('/alertes')}>
          <Icon name="settings" size={20} />
        </IconButton>
      </View>
      <View className={md ? '' : 'px-5'}>
        <Text accessibilityRole="header" className={`${typo.page} text-[27px]`}>
          Notifications
        </Text>
        <Text className="mt-1 text-[13.5px] leading-snug text-muted">Tout ce qui bouge du côté de vos candidatures et des nouvelles offres.</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} className={md ? 'mt-4' : '-mx-5 mt-4'} contentContainerClassName={cn('gap-2 pt-1.5', !md && 'px-5')}>
          {FILTERS.map(([id, label, ic]) => {
            const on = id === filter;
            return (
              <Pressable
                key={id}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                onPress={() => setFilter(store.set('notifFilter', id))}
                className={cn('h-[34px] shrink-0 flex-row items-center gap-1.5 rounded-full border px-3', on ? 'border-brand bg-brand' : 'border-line bg-white')}
              >
                <Icon name={ic} size={16} />
                <Text className={cn('text-[12px]', on && 'font-semibold')}>{label}</Text>
                {id === 'toutes' && unreadCount > 0 && (
                  <View className="absolute -right-1 -top-1.5 h-[18px] min-w-[18px] items-center justify-center rounded-full bg-brand-strong px-1">
                    <Text className="text-[10px] font-bold text-[#fff]">{unreadCount}</Text>
                  </View>
                )}
              </Pressable>
            );
          })}
        </ScrollView>
        {items.length > 0 && unreadCount > 0 && (
          <View className="mt-1 flex-row justify-end">
            <Pressable accessibilityRole="button" onPress={markAllRead}>
              <Text className="text-[12px] font-semibold text-info">Tout marquer comme lu</Text>
            </Pressable>
          </View>
        )}
        {loading ? (
          <View className="items-center justify-center py-16">
            <ActivityIndicator size="small" color={colors.brand.strong} />
            <Text className="mt-3 text-[12.5px] text-muted">Chargement des notifications...</Text>
          </View>
        ) : filtered.length ? (
          [...new Set(filtered.map((n) => n.day))].map((day) => (
            <View key={day}>
              <Text accessibilityRole="header" className="mb-2 mt-4 font-display text-[16px] font-bold">
                {day}
              </Text>
              <View className="gap-2">
                {filtered
                  .filter((n) => n.day === day)
                  .map((n) => {
                    const unread = n.unread;
                    return (
                      <Pressable key={n.id} accessibilityRole="button" onPress={() => open(n)} className="w-full flex-row items-center gap-3 rounded-[16px] border border-line bg-white py-3 pl-4 pr-2.5">
                        {unread && <View accessibilityLabel="Non lue" className="absolute left-1.5 h-2 w-2 rounded-full bg-brand" style={{ top: '50%', marginTop: -4 }} />}
                        <View className="h-11 w-11 items-center justify-center rounded-full" style={{ backgroundColor: n.tint }}>
                          <Icon name={n.ic as IconName} size={20} color={n.color || '#111'} />
                        </View>
                        <View className="min-w-0 flex-1">
                          <Text className={cn('text-[13px]', unread ? 'font-bold' : 'font-semibold')}>{n.title}</Text>
                          <Text className="mt-0.5 text-[11.5px] leading-snug text-muted">{n.text}</Text>
                          <Text className="mt-0.5 text-[10.5px] text-muted">{n.when}</Text>
                        </View>
                        {n.badge && (
                          <View className="shrink-0 rounded-md px-1.5 py-1" style={{ backgroundColor: n.badge[1] }}>
                            <Text className="text-[10px] font-semibold" style={{ color: n.badge[2] }}>
                              {n.badge[0]}
                            </Text>
                          </View>
                        )}
                        <Icon name="chevron-right" size={20} color={colors.muted} />
                      </Pressable>
                    );
                  })}
              </View>
            </View>
          ))
        ) : (
          <View className="items-center py-12">
            <View className="h-14 w-14 items-center justify-center rounded-full bg-brand-soft">
              <Icon name="bell" size={24} color={colors.brand.strong} />
            </View>
            <Text className="mt-3 text-center font-display text-[16px] font-bold">Aucune notification</Text>
            <Text className="mt-1 text-center text-[13px] text-muted">
              {filter === 'toutes'
                ? 'Vous êtes à jour ! Profitez du calme.'
                : `Aucune notification pour le filtre « ${filter} ».`}
            </Text>
          </View>
        )}
      </View>
    </AppPage>
  );
}
