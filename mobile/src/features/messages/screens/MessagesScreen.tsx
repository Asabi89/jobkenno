/**
 * Mockup #44 — Messages with recruiters (prototype frontend/js/pages/p44-messages.js · routes /messages and
 * /messages/:id, mockup ats_admin_message #10): the conversation list (no mockup: built in the app's style) and a
 * conversation — header (company, status, call, menu), the offer it is about (Voir l’offre / Ma candidature /
 * Planifier un entretien), messages, the interview invitation (.ics), composer. From 1024 px the list stays on the
 * left of the open conversation. Connected to /api/v1/conversations/.
 */
import * as DocumentPicker from 'expo-document-picker';
import { router, type Href } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Linking, Platform, Pressable, ScrollView, TextInput, View, useWindowDimensions, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { downloadIcs, interviews } from '@/api/interviews';
import {
  ATTACH_MAX,
  attachmentKind,
  chatArchived,
  isMuted,
  loadThreadMessages,
  markRead,
  plainText,
  send,
  sendAttachment,
  messagingApi,
  textRuns,
  threadById,
  toggleArchived,
  toggleMuted,
  useMessages,
  type ChatMessage,
  type Thread,
  type ThreadState,
} from '@/api/messages';
import { Sheet } from '@/features/profil/components/Sheet';
import { centred } from '@/shared/layout';
import { colors, shadows } from '@/shared/theme/tokens';
import { CompanyLogo, Icon, IconButton, Logo, TabBar, Text, cn, inputStyle, toast, typo, useBreakpoint, useTabBarSpace, type IconName } from '@/shared/ui';

const ATTACH_TYPES = ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'image/*'];

function AttachChip({ a }: { a: { name: string; size: string; kind: string } }) {
  const ic: IconName = a.kind === 'image' ? 'image' : a.kind === 'pdf' ? 'file-text' : 'file-text';
  return (
    <View className="min-w-[180px] flex-row items-center gap-2.5 rounded-[12px] bg-white p-2">
      <View className="h-9 w-9 shrink-0 items-center justify-center rounded-[9px] bg-field">
        <Icon name={ic} size={20} />
      </View>
      <View className="min-w-0 flex-1">
        <Text numberOfLines={1} className="text-[12.5px] font-medium">
          {a.name}
        </Text>
        <Text className="text-[11px] text-muted">{a.size}</Text>
      </View>
      <Icon name="download" size={16} color={colors.muted} />
    </View>
  );
}

const go = (href: string) => router.push(href as Href);

function OnlineDot() {
  return <View className="absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-white bg-success" />;
}

function ThreadList({ threads, active }: { threads: ThreadState[]; active?: string }) {
  return (
    <View className="gap-1">
      {threads.map(({ thread: t, messages: msgs, unread: isNew }) => {
        const c = { name: t.companyName || 'Entreprise', logo: t.companyLogo };
        const last = msgs[msgs.length - 1];
        const muted = isMuted(t.id);
        const unread = isNew && t.id !== active && !muted;
        const on = t.id === active;
        const jobTitle = t.title || 'Offre d’emploi';
        return (
          <Pressable
            key={t.id}
            accessibilityRole="button"
            accessibilityState={{ selected: on }}
            onPress={() => (active ? router.replace(`/messages/${t.id}` as Href) : go(`/messages/${t.id}`))}
            className={cn('flex-row items-center gap-3 rounded-[14px] p-2.5', on && 'bg-brand-softer')}
          >
            <View>
              <CompanyLogo company={c} size={48} rounded="rounded-[12px]" />
              {t.online && <OnlineDot />}
            </View>
            <View className="min-w-0 flex-1">
              <View className="flex-row items-center justify-between gap-2">
                <View className="flex min-w-0 flex-row items-center gap-1.5">
                  <Text numberOfLines={1} className="shrink text-[14px] font-bold">
                    {c.name}
                  </Text>
                  {muted && <Icon name="moon" size={14} color={colors.muted} />}
                </View>
                <Text className="shrink-0 text-[11.5px] text-muted">{last?.time || ''}</Text>
              </View>
              <Text numberOfLines={1} className="text-[12px] text-muted">
                {jobTitle}
              </Text>
              <View className="flex-row items-center gap-2">
                <Text numberOfLines={1} className={cn('min-w-0 flex-1 text-[12.5px]', unread ? 'font-semibold text-ink' : 'text-muted')}>
                  {last?.from === 'me' ? 'Vous : ' : ''}
                  {last ? plainText(last) : 'Nouvelle conversation'}
                </Text>
                {unread && <View className="h-2.5 w-2.5 shrink-0 rounded-full bg-danger" />}
              </View>
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

function Bubble({ t, m, md }: { t: Thread; m: ChatMessage; md: boolean }) {
  const text = (
    <Text className={cn('leading-[1.38]', md ? 'text-[14px]' : 'text-[12.5px]')}>
      {textRuns(m).map(([run, bold], k) =>
        bold ? (
          <Text key={k} className={cn('font-semibold leading-[1.38]', md ? 'text-[14px]' : 'text-[12.5px]')}>
            {run}
          </Text>
        ) : (
          run
        ),
      )}
    </Text>
  );
  const pad = md ? 'px-3.5 py-2.5' : 'px-3 py-2';
  if (m.from === 'me') {
    return (
      <View className="items-end">
        <View className={cn('rounded-[16px] rounded-br-[6px] bg-brand', m.attachment ? 'p-1.5' : pad)} style={{ maxWidth: md ? '70%' : '82%' }}>
          {m.attachment ? <AttachChip a={m.attachment} /> : text}
        </View>
        <View className="mt-0.5 flex-row items-center gap-1">
          <Text className="text-[11px] text-muted">{m.time}</Text>
          <Icon name={m.local ? 'check' : 'check-check'} size={16} strokeWidth={2.2} color={colors.info.DEFAULT} />
        </View>
      </View>
    );
  }
  return (
    <View className="flex-row items-start gap-2.5">
      <CompanyLogo company={{ name: t.companyName || 'Entreprise', logo: t.companyLogo }} size={30} rounded="rounded-[8px]" />
      <View className="min-w-0" style={{ maxWidth: md ? '70%' : '78%' }}>
        <View className={cn('rounded-[16px] rounded-tl-[6px] bg-field', pad)}>
          {text}
          {m.ics && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Télécharger ${m.ics.name}`}
              onPress={async () => {
                const itw = interviews().find((i) => i.id === t.interview || (t.app && i.app === t.app));
                if (!itw) {
                  toast('Détails de l’entretien indisponibles.', 'warning');
                  return;
                }
                const ok = await downloadIcs(itw, m.ics?.name || `entretien-${itw.company}.ics`);
                if (ok) toast('Invitation téléchargée : ouvrez-la pour l’ajouter à votre agenda.', 'success');
                else toast('Partage indisponible sur cet appareil.', 'warning');
              }}
              className="mt-2.5 flex-row items-center gap-3 rounded-[12px] bg-white p-2.5"
            >
              <View className="h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-info-soft">
                <Icon name="calendar-days" size={20} color={colors.info.DEFAULT} />
              </View>
              <View className="min-w-0 flex-1">
                <Text numberOfLines={1} className="text-[13px] font-medium">
                  {m.ics.name}
                </Text>
                <Text className="text-[11.5px] text-muted">{m.ics.size} · Fichier calendrier</Text>
              </View>
              <Icon name="download" size={20} />
            </Pressable>
          )}
        </View>
        <Text className="mt-0.5 text-[11px] text-muted">{m.time}</Text>
      </View>
    </View>
  );
}

function Chip({ label, icon, soft, onPress, md }: { label: string; icon?: 'calendar'; soft?: boolean; onPress: () => void; md: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      className={cn('shrink-0 flex-row items-center gap-1 rounded-full', md ? 'h-8 px-3' : 'h-[26px] px-2.5', soft ? 'bg-brand-soft' : 'bg-field')}
    >
      {icon && <Icon name={icon} size={14} />}
      <Text className={cn('font-medium', md ? 'text-[12px]' : 'text-[11px]')}>{label}</Text>
    </Pressable>
  );
}

function MenuRow({ ic, label, onPress, danger }: { ic: IconName; label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className="h-12 flex-row items-center gap-3 rounded-[12px] px-3 active:bg-field">
      <Icon name={ic} size={20} color={danger ? colors.danger.DEFAULT : undefined} />
      <Text className={cn('text-[14.5px]', danger && 'text-danger')}>{label}</Text>
    </Pressable>
  );
}

function Conversation({ t, messages, md, lg }: { t: Thread; messages: ChatMessage[]; md: boolean; lg: boolean }) {
  const insets = useSafeAreaInsets();
  const scroll = useRef<ScrollViewInstance>(null);
  const [draft, setDraft] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const c = { name: t.companyName || 'Entreprise', logo: t.companyLogo };
  const j = { id: t.job, title: t.title || 'Offre d’emploi', short: t.title || 'Offre', city: 'France' };
  const submit = () => {
    const text = draft.trim();
    if (!text) return;
    send(t.id, text);
    setDraft('');
  };
  const attach = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: ATTACH_TYPES, copyToCacheDirectory: true });
    const f = res.canceled ? null : res.assets[0];
    if (!f) return;
    if (!attachmentKind(f.name, f.mimeType ?? '')) return toast('Formats acceptés : PDF, DOC/DOCX ou image.', 'error');
    if ((f.size ?? 0) > ATTACH_MAX) return toast('Fichier trop lourd (10 Mo maximum).', 'error');
    sendAttachment(t.id, { uri: f.uri, name: f.name, size: f.size ?? 0, mimeType: f.mimeType ?? undefined, file: f.file });
    toast('Pièce jointe envoyée.', 'success');
  };
  const muted = isMuted(t.id);
  return (
    <View className={cn('min-h-0 flex-1 bg-canvas', md && 'rounded-[20px] border border-line bg-white')}>
      <View className={cn('flex-row items-center gap-3 px-3 pb-2 pt-3', md && 'border-b border-line px-4')}>
        {!lg && (
          <IconButton accessibilityLabel="Retour" onPress={() => (router.canGoBack() ? router.back() : router.replace('/messages' as Href))}>
            <Icon name="arrow-left" size={24} strokeWidth={2.2} />
          </IconButton>
        )}
        <View>
          <CompanyLogo company={c} size={44} rounded="rounded-[10px]" />
          {t.online && <OnlineDot />}
        </View>
        <View className="min-w-0 flex-1">
          <Text numberOfLines={1} className="font-display text-[16px] font-bold">
            {c.name}
          </Text>
          <Text className="text-[12px] text-muted">{t.online ? 'En ligne maintenant' : 'Répond en général sous 24 h'}</Text>
        </View>
        <IconButton
          accessibilityLabel="Appeler le recruteur"
          onPress={() => {
            if (t.companyPhone) Linking.openURL(`tel:${t.companyPhone}`).catch(() => toast('Impossible de lancer l’appel sur cet appareil.'));
            else toast('Le recruteur n’a pas encore partagé de numéro de téléphone.');
          }}
        >
          <Icon name="phone" size={22} strokeWidth={2.2} />
        </IconButton>
        <IconButton accessibilityLabel="Plus d’options" onPress={() => setMenuOpen(true)}>
          <Icon name="ellipsis-vertical" size={22} strokeWidth={2.2} />
        </IconButton>
      </View>
      <View className={cn('mx-3 rounded-[16px] border border-line bg-white p-3', md && 'mx-4 mt-3')} style={{ boxShadow: shadows.card }}>
        <Pressable accessibilityRole="link" onPress={() => go(`/offre/${j.id}`)} className="flex-row items-center gap-3">
          <CompanyLogo company={c} size={44} rounded="rounded-[10px]" />
          <View className="min-w-0 flex-1">
            <Text className={cn('font-bold leading-snug', md ? 'text-[13.5px]' : 'text-[12.5px]')}>{t.title || j.short || j.title}</Text>
            <View className="mt-0.5 flex-row flex-wrap items-center gap-x-1.5">
              <Icon name="map-pin" size={14} color={colors.muted} />
              <Text className={cn('text-muted', md ? 'text-[12px]' : 'text-[11.5px]')}>{j.city || 'France'}</Text>
              <Text className={cn('text-muted', md ? 'text-[12px]' : 'text-[11.5px]')}>•</Text>
              <Icon name="briefcase-business" size={14} color={colors.muted} />
              <Text className={cn('text-muted', md ? 'text-[12px]' : 'text-[11.5px]')}>{t.mode}</Text>
            </View>
          </View>
          <Icon name="chevron-right" size={20} color={colors.muted} />
        </Pressable>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mt-2" contentContainerClassName={cn(md ? 'gap-1.5 pl-[56px]' : 'gap-1 pl-[52px]')}>
          <Chip md={md} label="Voir l’offre" onPress={() => go(`/offre/${j.id}`)} />
          <Chip md={md} label="Ma candidature" onPress={() => go(`/candidatures/${t.app}`)} />
          <Chip md={md} soft icon="calendar" label="Planifier un entretien" onPress={() => go('/entretiens')} />
        </ScrollView>
      </View>
      <ScrollView
        ref={scroll}
        className="min-h-0 flex-1"
        contentContainerClassName={cn('px-3 pb-3 pt-3', md && 'px-4')}
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
        keyboardShouldPersistTaps="handled"
      >
        <View className="mb-3 self-center rounded-full bg-field px-3 py-1">
          <Text className="text-[12px]">Aujourd’hui</Text>
        </View>
        <View className="gap-2.5">
          {messages.map((m, k) => (
            <Bubble key={k} t={t} m={m} md={md} />
          ))}
        </View>
      </ScrollView>
      <View
        className={cn('flex-row items-center gap-2 border-t border-line bg-white px-3 pt-2.5', md && 'rounded-b-[20px] px-4')}
        style={{ paddingBottom: md ? 10 : Math.max(10, insets.bottom) }}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Joindre un fichier"
          onPress={attach}
          className="h-11 w-11 shrink-0 items-center justify-center rounded-full bg-field"
        >
          <Icon name="paperclip" size={20} />
        </Pressable>
        <View className="h-11 min-w-0 flex-1 flex-row items-center gap-2 rounded-full bg-field pl-4 pr-1.5">
          <TextInput
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={submit}
            submitBehavior="submit"
            returnKeyType="send"
            maxLength={2000}
            accessibilityLabel="Écrire un message"
            placeholder="Écrire un message…"
            placeholderTextColor={colors.faint}
            autoComplete="off"
            className="h-full min-w-0 flex-1 text-[14px] text-ink"
            style={inputStyle()}
          />
          <Pressable accessibilityRole="button" accessibilityLabel="Ajouter un emoji" onPress={() => setDraft((v) => `${v}🙂`)} className="h-9 w-9 items-center justify-center rounded-full">
            <Icon name="smile" size={22} />
          </Pressable>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Envoyer" onPress={submit} className="h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand">
          <Icon name="send" size={20} strokeWidth={2.2} />
        </Pressable>
      </View>
      {menuOpen && (
        <Sheet title={c.name} maxWidth={420} onClose={() => setMenuOpen(false)}>
          <View className="mt-2">
            <MenuRow
              ic={muted ? 'bell-ring' : 'bell'}
              label={muted ? 'Réactiver les notifications' : 'Couper les notifications'}
              onPress={() => {
                const on = toggleMuted(t.id).includes(t.id);
                setMenuOpen(false);
                toast(on ? 'Notifications coupées pour cette conversation.' : 'Notifications réactivées.', 'success');
              }}
            />
            <MenuRow
              ic="archive"
              label="Archiver la conversation"
              onPress={() => {
                toggleArchived(t.id);
                setMenuOpen(false);
                toast('Conversation archivée.', 'success');
                router.replace('/messages' as Href);
              }}
            />
            <MenuRow
              ic="flag"
              label="Signaler ce recruteur"
              danger
              onPress={async () => {
                setMenuOpen(false);
                try {
                  await messagingApi.report(t.id);
                  toast('Recruteur signalé. Notre équipe vérifie.', 'success');
                } catch {
                  toast('Impossible d’envoyer le signalement. Réessayez.', 'error');
                }
              }}
            />
          </View>
        </Sheet>
      )}
    </View>
  );
}

export function MessagesScreen({ id }: { id?: string }) {
  const { threads, byId } = useMessages();
  const [view, setView] = useState<'active' | 'archived'>('active');
  const archived = chatArchived();
  const archN = threads.filter((s) => archived.includes(s.thread.id)).length;
  const visibleThreads = threads.filter((s) => (view === 'archived' ? archived.includes(s.thread.id) : !archived.includes(s.thread.id)));
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { md, lg } = useBreakpoint();
  const tabSpace = useTabBarSpace();
  const t = id ? (byId[id]?.thread || threadById(id)) : undefined;

  const activeId = t?.id;
  useEffect(() => {
    if (!activeId) return;
    markRead(activeId);
    loadThreadMessages(activeId);
  }, [activeId]);

  const list = (
    <View className={lg ? 'min-h-0 w-[330px]' : 'min-h-0 flex-1'}>
      {!t && !md && (
        <View className="flex-row items-center justify-between px-5 pt-3">
          <Logo size="md" />
        </View>
      )}
      <View className={lg ? '' : 'px-5 pt-4'}>
        <Text accessibilityRole="header" className={cn(typo.page, 'text-[26px]')}>
          Messages
        </Text>
        <Text className="mt-1 text-[13.5px] text-muted">Vos échanges avec les recruteurs.</Text>
      </View>
      <ScrollView className="mt-3 min-h-0 flex-1" contentContainerClassName={lg ? 'pb-4' : 'px-3 pb-4'} contentContainerStyle={!t && !md ? { paddingBottom: 16 + tabSpace } : undefined}>
        <ThreadList threads={visibleThreads} active={t?.id} />
        {view === 'archived' ? (
          <Pressable accessibilityRole="button" onPress={() => setView('active')} className="mt-1 h-10 flex-row items-center justify-center gap-2 rounded-[12px]">
            <Icon name="arrow-left" size={16} strokeWidth={2} color={colors.muted} />
            <Text className="text-[13px] font-medium text-muted">Retour aux conversations</Text>
          </Pressable>
        ) : archN ? (
          <Pressable accessibilityRole="button" onPress={() => setView('archived')} className="mt-1 h-10 flex-row items-center justify-center gap-2 rounded-[12px]">
            <Icon name="archive" size={16} strokeWidth={2} color={colors.muted} />
            <Text className="text-[13px] font-medium text-muted">Archivées ({archN})</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </View>
  );

  const empty = (
    <View className="flex-1 items-center justify-center rounded-[20px] border border-line bg-white">
      <View className="h-14 w-14 items-center justify-center rounded-full bg-brand-soft">
        <Icon name="message-square-text" size={28} />
      </View>
      <Text className="mt-3 font-display text-[17px] font-bold">Choisissez une conversation</Text>
      <Text className="mt-1 text-[13px] text-muted">Vos échanges avec les recruteurs s’affichent ici.</Text>
    </View>
  );

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      enabled={!!t}
      className="flex-1 bg-canvas"
      style={{ paddingTop: md ? 0 : insets.top }}
    >
      <View className="min-h-0 flex-1 flex-row gap-5" style={md ? { paddingHorizontal: lg ? centred(width, 1280, 32) : centred(width, 1040, 24), paddingVertical: 24 } : undefined}>
        {(!t || lg) && list}
        {t ? <Conversation key={t.id} t={t} messages={byId[t.id]?.messages || t.messages || []} md={md} lg={lg} /> : lg ? empty : null}
      </View>
      {!t && !md && <TabBar active="candidatures" />}
    </KeyboardAvoidingView>
  );
}
