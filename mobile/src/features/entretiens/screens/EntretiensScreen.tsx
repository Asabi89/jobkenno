/**
 * Mockup #43 — Mes entretiens (prototype frontend/js/pages/p43-entretiens.js · route /entretiens, mockup
 * ats_admin_message #4, variant of #2): filters À venir / Passés / Annulés / Tous with real counts, interview cards
 * (status, date, place, actions), « … » sheet (agenda, write to the recruiter, other slot, cancel). The app keeps its
 * own tab bar and header (bell + messages), not the mockup's.
 */
import { router, type Href } from 'expo-router';
import { useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, View } from 'react-native';

import { cancelInterview, companyNameOf, downloadIcs, interviewsApi, isUpcoming, longDate, useInterviews, type Interview, type InterviewStatus } from '@/api/interviews';
import { Sheet } from '@/features/profil/components/Sheet';
import { AppPage, HeaderActions } from '@/shared/layout';
import { store } from '@/shared/storage';
import { colors, shadows } from '@/shared/theme/tokens';
import { Button, CompanyLogo, Grid, Icon, IconButton, Logo, TabBar, Text, cn, confirm, toast, typo, useBreakpoint, type IconName } from '@/shared/ui';

type Filter = 'upcoming' | 'done' | 'cancelled' | 'all';
const FILTERS: [Filter, string, (i: Interview) => boolean][] = [
  ['upcoming', 'À venir', isUpcoming],
  ['done', 'Passés', (i) => i.status === 'done'],
  ['cancelled', 'Annulés', (i) => i.status === 'cancelled'],
  ['all', 'Tous', () => true],
];

const PILL: Record<InterviewStatus, [IconName, string, string, string]> = {
  confirmed: ['check', 'Confirmé', 'bg-success-soft', colors.success.DEFAULT],
  upcoming: ['calendar', 'À venir', 'bg-info-soft', colors.info.DEFAULT],
  done: ['circle-check', 'Terminé', 'bg-field', colors.muted],
  cancelled: ['circle-x', 'Annulé', 'bg-danger-soft', colors.danger.DEFAULT],
};

function Pill({ status }: { status: InterviewStatus }) {
  const [ic, label, bg, color] = PILL[status];
  return (
    <View className={cn('h-[22px] shrink-0 flex-row items-center gap-1 rounded-full px-2', bg)}>
      <Icon name={ic} size={12} strokeWidth={2.4} color={color} />
      <Text className="text-[11px] font-semibold" style={{ color }}>
        {label}
      </Text>
    </View>
  );
}

function Action({ icon, label, onPress, md }: { icon: IconName; label: string; onPress: () => void; md: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className={cn('shrink-0 flex-row items-center rounded-full bg-field', md ? 'h-8 gap-1.5 px-3' : 'h-[26px] gap-1 px-2')}>
      <Icon name={icon} size={14} />
      <Text className={cn('font-medium', md ? 'text-[12px]' : 'text-[10.5px]')}>{label}</Text>
    </Pressable>
  );
}

function details(i: Interview) {
  if (i.app) router.push(`/candidatures/${i.app}` as Href);
  else toast('Le détail de cette candidature n’est plus disponible.');
}

function Card({ i, md, onMore, onPrep }: { i: Interview; md: boolean; onMore: (i: Interview) => void; onPrep: (i: Interview) => void }) {
  const live = isUpcoming(i);
  const meta = cn('text-muted', md ? 'text-[12.5px]' : 'text-[11px]');
  const comp = { name: companyNameOf(i), logo: i.companyLogo };
  return (
    <View className={cn('flex-1 rounded-[14px] border border-line bg-white', md ? 'p-3.5' : 'p-2.5 pr-3', i.status === 'cancelled' && 'opacity-70')} style={{ boxShadow: shadows.card }}>
      <View className="flex-row gap-3">
        <CompanyLogo company={comp} size={46} rounded="rounded-[10px]" />
        <Pressable accessibilityRole="button" accessibilityLabel={`${companyNameOf(i)}, ${i.title}`} onPress={() => details(i)} className="min-w-0 flex-1">
          <View className="flex-row items-start justify-between gap-2">
            <Text className={cn('shrink font-bold', md ? 'text-[14px]' : 'text-[12px]')}>{companyNameOf(i)}</Text>
            <Pill status={i.status} />
          </View>
          <View className="flex-row items-center justify-between gap-2">
            <Text className={cn('shrink font-bold leading-snug', md ? 'text-[14px]' : 'text-[12px]')}>{i.title}</Text>
            <Icon name="chevron-right" size={20} color={colors.muted} />
          </View>
          <View className="mt-0.5 flex-row flex-wrap items-center gap-x-1.5">
            <Icon name="calendar" size={14} color={colors.muted} />
            <Text className={meta}>{longDate(i.date)}</Text>
            <Text className={meta}>•</Text>
            <Text className={meta}>{i.time}</Text>
          </View>
          <View className="mt-0.5 flex-row items-center gap-1.5">
            <Icon name="map-pin" size={14} color={colors.muted} />
            <Text className={meta}>{i.place}</Text>
          </View>
        </Pressable>
      </View>
      {live && (
        <View className={cn('mt-2 flex-row flex-wrap pl-[56px]', md ? 'gap-2' : 'gap-1')}>
          <Action md={md} icon="calendar" label="Voir les détails" onPress={() => details(i)} />
          {i.online ? (
            <Action md={md} icon="video" label="Rejoindre" onPress={async () => {
              if (i.videoUrl) await Linking.openURL(i.videoUrl);
              else toast('Le lien de visio sera disponible le jour de l’entretien.');
            }} />
          ) : (
            <Action md={md} icon="file-text" label="Préparer mon entretien" onPress={() => onPrep(i)} />
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Plus d’actions pour ${companyNameOf(i)}`}
            onPress={() => onMore(i)}
            className={cn('w-8 shrink-0 items-center justify-center rounded-full bg-field', md ? 'h-8' : 'h-[26px]')}
          >
            <Icon name="ellipsis" size={16} strokeWidth={2.4} />
          </Pressable>
        </View>
      )}
    </View>
  );
}

/** Bottom sheet of the « … » button (centred dialog from 768 px). */
function MoreSheet({ i, onClose }: { i: Interview; onClose: () => void }) {
  const { md } = useBreakpoint();
  const row = (icon: IconName, label: string, onPress: () => void, danger = false) => (
    <Pressable accessibilityRole="button" onPress={onPress} className="h-12 flex-row items-center gap-3 rounded-[12px] px-3 active:bg-field">
      <Icon name={icon} size={20} color={danger ? colors.danger.DEFAULT : undefined} />
      <Text className={cn('text-[14.5px]', danger && 'text-danger')}>{label}</Text>
    </Pressable>
  );
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Fermer" onPress={onClose} className={cn('flex-1 bg-ink/30', md ? 'items-center justify-center p-6' : 'justify-end')}>
        <Pressable accessibilityViewIsModal accessibilityLabel="Actions de l’entretien" onPress={() => {}} className={cn('w-full bg-white p-5 pb-7', md ? 'max-w-[420px] rounded-[24px]' : 'rounded-t-[24px]')}>
          <Text className="font-display text-[17px] font-bold">{companyNameOf(i)}</Text>
          <Text className="text-[13px] text-muted">
            {longDate(i.date)} • {i.time}
          </Text>
          <View className="mt-3 gap-1">
            {row('calendar-plus', 'Ajouter à mon agenda', async () => {
              onClose();
              if (await downloadIcs(i)) toast('Fichier agenda téléchargé.', 'success');
              else toast('Partage indisponible sur cet appareil.', 'warning');
            })}
            {row('message-square-text', 'Écrire au recruteur', () => {
              onClose();
              router.push(`/messages/${i.company}` as Href);
            })}
            {row('calendar-clock', 'Demander un autre créneau', async () => {
              onClose();
              try {
                await interviewsApi.reschedule(i.id);
                toast('Demande envoyée au recruteur. Il vous proposera un autre créneau.', 'success');
              } catch {
                toast('Impossible d’envoyer la demande. Réessayez.', 'error');
              }
            })}
            {row(
              'circle-x',
              'Annuler l’entretien',
              async () => {
                onClose();
                const ok = await confirm({ title: 'Annuler l’entretien ?', message: `Avec ${companyNameOf(i)}, ${longDate(i.date)}.`, detail: 'Le recruteur sera prévenu.', icon: 'calendar', confirmLabel: 'Annuler l’entretien', cancelLabel: 'Garder' });
                if (!ok) return;
                cancelInterview(i.id);
                toast('Entretien annulé. Le recruteur est prévenu.', 'success');
              },
              true,
            )}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function PrepList({ icon, title, items }: { icon: IconName; title: string; items: string[] }) {
  return (
    <>
      <View className="mt-4 flex-row items-center gap-2">
        <Icon name={icon} size={16} strokeWidth={2} color={colors.muted} />
        <Text className="text-[13px] font-semibold uppercase tracking-wide text-muted">{title}</Text>
      </View>
      <View className="mt-1.5 gap-1.5">
        {items.map((x, k) => (
          <View key={k} className="flex-row gap-2">
            <View className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-brand" />
            <Text className="flex-1 text-[13.5px] leading-snug">{x}</Text>
          </View>
        ))}
      </View>
    </>
  );
}

/** Fiche de préparation (prototype p43) : questions fréquentes, questions à poser, conseils, infos entreprise. */
function PrepSheet({ i, onClose }: { i: Interview; onClose: () => void }) {
  const c = { name: companyNameOf(i), logo: i.companyLogo };
  const t = i.title.toLowerCase();
  const roleQ: string[] = [];
  if (/react|frontend|front/.test(t)) roleQ.push('Comment gérez-vous l’état et les performances d’une application React ?');
  if (/\.net|c#|backend|back|java|node/.test(t)) roleQ.push('Décrivez l’architecture d’une API que vous avez conçue.');
  if (/devops|cloud/.test(t)) roleQ.push('Comment mettez-vous en place une chaîne CI/CD fiable ?');
  if (/fullstack/.test(t)) roleQ.push('Comment répartissez-vous la logique entre le front et le back ?');
  const questions = [
    '« Présentez-vous en quelques minutes. »',
    `« Pourquoi ${c.name} et pourquoi ce poste ? »`,
    '« Parlez-nous d’un projet dont vous êtes fier. »',
    '« Vos points forts et vos axes de progrès ? »',
    ...roleQ.slice(0, 2),
  ];
  const ask = ['À quoi ressemble une semaine type dans l’équipe ?', 'Quels sont les prochains défis techniques ?', 'Comment se passe l’intégration d’un nouvel arrivant ?'];
  const tips: [IconName, string][] = [
    [i.online ? 'wifi' : 'map-pin', i.online ? 'Testez votre micro et votre caméra 10 min avant.' : 'Repérez le trajet, arrivez 10 min en avance.'],
    ['file-text', 'Relisez l’offre et votre CV, gardez un exemple par compétence clé.'],
    ['message-circle', 'Préparez 2 ou 3 questions à poser en fin d’entretien.'],
  ];
  return (
    <Sheet
      title={
        <View className="min-w-0 flex-1 flex-row items-center gap-3">
          <CompanyLogo company={c} size={44} rounded="rounded-[10px]" />
          <View className="min-w-0 flex-1">
            <Text className="font-display text-[17px] font-bold leading-tight">Préparer mon entretien</Text>
            <Text numberOfLines={1} className="text-[12.5px] text-muted">
              {companyNameOf(i)} • {i.title}
            </Text>
          </View>
        </View>
      }
      maxWidth={520}
      onClose={onClose}
    >
      <View className="mt-3 flex-row flex-wrap gap-x-4 gap-y-1 rounded-[12px] bg-field p-3">
        <View className="flex-row items-center gap-1.5">
          <Icon name="calendar" size={14} color={colors.muted} />
          <Text className="text-[12.5px]">
            {longDate(i.date)} • {i.time}
          </Text>
        </View>
        <View className="flex-row items-center gap-1.5">
          <Icon name={i.online ? 'video' : 'map-pin'} size={14} color={colors.muted} />
          <Text className="text-[12.5px]">{i.place}</Text>
        </View>
      </View>
      <PrepList icon="circle-help" title="Questions fréquentes" items={questions} />
      <PrepList icon="lightbulb" title="À poser au recruteur" items={ask} />
      <View className="mt-4 flex-row items-center gap-2">
        <Icon name="circle-check" size={16} strokeWidth={2} color={colors.muted} />
        <Text className="text-[13px] font-semibold uppercase tracking-wide text-muted">Le jour J</Text>
      </View>
      <View className="mt-1.5 gap-2">
        {tips.map(([ic, txt], k) => (
          <View key={k} className="flex-row items-center gap-2.5">
            <Icon name={ic} size={16} strokeWidth={2} />
            <Text className="flex-1 text-[13.5px] leading-snug">{txt}</Text>
          </View>
        ))}
      </View>
      <View className="mt-5 flex-row gap-2">
        <View className="flex-1">
          <Button
            variant="outline"
            left={<Icon name="calendar-plus" size={16} strokeWidth={2} />}
            onPress={async () => {
              if (await downloadIcs(i)) toast('Fichier agenda téléchargé.', 'success');
              else toast('Partage indisponible sur cet appareil.', 'warning');
            }}
          >
            Agenda
          </Button>
        </View>
        <View className="flex-1">
          <Button onPress={onClose}>C’est noté</Button>
        </View>
      </View>
    </Sheet>
  );
}

const MONTHS_FR = ['Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin', 'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'];
const CAL_DOT: Record<InterviewStatus, string> = { confirmed: 'bg-success', upcoming: 'bg-info', done: 'bg-[#9AA1AC]', cancelled: 'bg-danger' };

/** Month calendar (prototype p43) : interviews placed on their day, Monday-first, ‹ › navigation. */
function CalendarSheet({ all, onClose, onDay }: { all: Interview[]; onClose: () => void; onDay: (i: Interview) => void }) {
  const base = new Date(`${(all.find(isUpcoming) || all[0]).date}T12:00:00`);
  const [ym, setYm] = useState({ y: base.getFullYear(), m: base.getMonth() });
  const byDay: Record<number, Interview[]> = {};
  all.forEach((i) => {
    const d = new Date(`${i.date}T12:00:00`);
    if (d.getFullYear() === ym.y && d.getMonth() === ym.m) (byDay[d.getDate()] ||= []).push(i);
  });
  const startPad = (new Date(ym.y, ym.m, 1).getDay() + 6) % 7;
  const days = new Date(ym.y, ym.m + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(startPad).fill(null), ...Array.from({ length: days }, (_, k) => k + 1)];
  const monthList = Object.keys(byDay)
    .map(Number)
    .sort((a, b) => a - b)
    .flatMap((d) => byDay[d]);
  const move = (delta: number) => {
    let m = ym.m + delta;
    let y = ym.y;
    if (m < 0) {
      m = 11;
      y--;
    } else if (m > 11) {
      m = 0;
      y++;
    }
    setYm({ y, m });
  };
  return (
    <Sheet
      title={
        <View className="min-w-0 flex-1 flex-row items-center justify-between">
          <Text className="font-display text-[18px] font-bold">
            {MONTHS_FR[ym.m]} {ym.y}
          </Text>
          <View className="flex-row items-center gap-1">
            <IconButton className="h-9 w-9" accessibilityLabel="Mois précédent" onPress={() => move(-1)}>
              <Icon name="chevron-left" size={20} strokeWidth={2.2} />
            </IconButton>
            <IconButton className="h-9 w-9" accessibilityLabel="Mois suivant" onPress={() => move(1)}>
              <Icon name="chevron-right" size={20} strokeWidth={2.2} />
            </IconButton>
          </View>
        </View>
      }
      maxWidth={460}
      onClose={onClose}
    >
      <View className="mt-3 flex-row">
        {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, k) => (
          <View key={k} className="flex-1 items-center">
            <Text className="text-[11px] font-semibold text-muted">{d}</Text>
          </View>
        ))}
      </View>
      <View className="mt-1 flex-row flex-wrap">
        {cells.map((day, k) => {
          const items = day ? byDay[day] || [] : [];
          return (
            <View key={k} style={{ width: `${100 / 7}%` }} className="items-center">
              {day ? (
                <Pressable
                  accessibilityRole="button"
                  disabled={!items.length}
                  onPress={() => items[0] && onDay(items[0])}
                  className="h-11 w-full items-center justify-center rounded-[10px]"
                >
                  <Text className={cn('text-[13px]', items.length ? 'font-bold' : 'text-muted')}>{day}</Text>
                  {items.length ? (
                    <View className="mt-0.5 flex-row gap-0.5">
                      {items.slice(0, 3).map((i, n) => (
                        <View key={n} className={cn('h-1.5 w-1.5 rounded-full', CAL_DOT[i.status])} />
                      ))}
                    </View>
                  ) : null}
                </Pressable>
              ) : (
                <View className="h-11 w-full" />
              )}
            </View>
          );
        })}
      </View>
      <View className="mt-4">
        {monthList.length ? (
          <>
            <Text className="text-[13px] font-semibold">{monthList.length} entretien(s) ce mois-ci</Text>
            <View className="mt-2 gap-2">
              {monthList.map((i) => (
                <Pressable
                  key={i.id}
                  accessibilityRole="button"
                  onPress={() => onDay(i)}
                  className="flex-row items-center gap-3 rounded-[12px] border border-line p-2.5"
                >
                  <CompanyLogo company={{ name: companyNameOf(i), logo: i.companyLogo }} size={36} rounded="rounded-[9px]" />
                  <View className="min-w-0 flex-1">
                    <Text numberOfLines={1} className="text-[13px] font-semibold">
                      {companyNameOf(i)}
                    </Text>
                    <Text numberOfLines={1} className="text-[11.5px] text-muted">
                      {longDate(i.date)} • {i.time}
                    </Text>
                  </View>
                  <View className={cn('h-2.5 w-2.5 rounded-full', CAL_DOT[i.status])} />
                </Pressable>
              ))}
            </View>
          </>
        ) : (
          <View className="rounded-[12px] border border-dashed border-line p-5">
            <Text className="text-center text-[13px] text-muted">Aucun entretien ce mois-ci.</Text>
          </View>
        )}
      </View>
    </Sheet>
  );
}

export function EntretiensScreen() {
  const { md } = useBreakpoint();
  const all = useInterviews();
  const [active, setActive] = useState<Filter>(() => store.get<Filter>('itwFilter', 'upcoming'));
  const [more, setMore] = useState<Interview | null>(null);
  const [prep, setPrep] = useState<Interview | null>(null);
  const [calOpen, setCalOpen] = useState(false);
  const pick = (f: Filter) => setActive(store.set('itwFilter', f));
  const cols = md ? 2 : 1;
  const test = FILTERS.find((f) => f[0] === active)![2];
  const list = all.filter(test);
  const empty = (
    <View className="rounded-[18px] border border-dashed border-line p-6">
      <Text className="text-center text-[13px] text-muted">Aucun entretien ici. Le prochain viendra, on y croit.</Text>
    </View>
  );
  const cards = (items: Interview[], gap: number) => (items.length ? <Grid items={items} cols={cols} gap={gap} render={(i) => <Card i={i} md={md} onMore={setMore} onPrep={setPrep} />} /> : empty);
  const h2 = cn('font-display font-bold', md ? 'text-[18px]' : 'text-[15px]');

  return (
    <AppPage
      header={
        md ? undefined : (
          <View className="flex-row items-center justify-between bg-canvas px-5 pt-3">
            <Logo size="md" />
            <HeaderActions />
          </View>
        )
      }
      tabBar={<TabBar active="candidatures" />}
      pb={24}
    >
      <View className={md ? '' : 'pt-4'}>
        <Text accessibilityRole="header" className={cn(typo.page, md ? 'text-[30px]' : 'text-[24px]')}>
          Mes entretiens
        </Text>
        <Text className="mt-0.5 text-[13.5px] text-muted">Tous vos entretiens au même endroit.</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} className={cn('mt-3.5', !md && '-mx-5')} contentContainerClassName={cn('gap-2 pb-1', !md && 'px-5')}>
          {FILTERS.map(([id, label, t]) => {
            const on = id === active;
            return (
              <Pressable
                key={id}
                accessibilityRole="tab"
                accessibilityState={{ selected: on }}
                onPress={() => pick(id)}
                className={cn('shrink-0 flex-row items-center gap-1.5 rounded-full', md ? 'h-10 px-4' : 'h-[30px] px-3.5', on ? 'bg-brand' : 'bg-field')}
              >
                <Text className={cn(md ? 'text-[14px]' : 'text-[12.5px]', on && 'font-semibold')}>{label}</Text>
                <View className={cn('items-center justify-center rounded-full px-1', md ? 'h-6 min-w-6' : 'h-[18px] min-w-[18px]', on ? 'bg-ink' : 'bg-[#6B7280]')}>
                  <Text className={cn('font-semibold text-[#fff]', md ? 'text-[12px]' : 'text-[10.5px]')}>{all.filter(t).length}</Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
        {active === 'upcoming' ? (
          <>
            <View className="mt-4 flex-row items-center justify-between">
              <Text accessibilityRole="header" className={h2}>
                Prochains entretiens
              </Text>
              <Pressable accessibilityRole="button" onPress={() => setCalOpen(true)} className="flex-row items-center gap-1.5">
                <Text className={cn('text-muted', md ? 'text-[13.5px]' : 'text-[12px]')}>Voir le calendrier</Text>
                <Icon name="calendar-days" size={16} strokeWidth={1.9} color={colors.muted} />
              </Pressable>
            </View>
            <View className="mt-2.5">{cards(list, md ? 12 : 10)}</View>
            <View className="mt-6 flex-row items-center justify-between">
              <Text accessibilityRole="header" className={h2}>
                Entretiens passés
              </Text>
              <Pressable accessibilityRole="button" onPress={() => pick('done')} className="flex-row items-center gap-1">
                <Text className={cn('font-medium text-info', md ? 'text-[13.5px]' : 'text-[12px]')}>Voir tout</Text>
                <Icon name="chevron-right" size={16} strokeWidth={2.2} color={colors.info.DEFAULT} />
              </Pressable>
            </View>
            <View className="mt-3">{cards(all.filter((i) => i.status === 'done').slice(0, 2), 12)}</View>
          </>
        ) : (
          <View className="mt-5">{cards(list, 12)}</View>
        )}
      </View>
      {more && <MoreSheet i={more} onClose={() => setMore(null)} />}
      {prep && <PrepSheet i={prep} onClose={() => setPrep(null)} />}
      {calOpen && (
        <CalendarSheet
          all={all}
          onClose={() => setCalOpen(false)}
          onDay={(i) => {
            setCalOpen(false);
            details(i);
          }}
        />
      )}
    </AppPage>
  );
}
