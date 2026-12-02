/**
 * Messages with recruiters — connected to Django backend /api/v1/conversations/
 * when signed in. Never falls back to mock/demo data.
 */
import { apiClient } from '@/shared/api';
import { fileField } from '@/shared/api/client';
import { isSignedIn } from '@/shared/session';
import { store } from '@/shared/storage';

import { liveSource } from './live';

export type ChatMessage = {
  from: 'them' | 'me';
  time: string;
  text?: string;
  html?: string;
  ics?: { name: string; size: string };
  attachment?: { name: string; size: string; kind: string; url?: string };
  local?: boolean;
};

export type Thread = {
  id: string;
  company: string;
  companyName?: string;
  companyLogo?: string | any;
  companyPhone?: string;
  job: string;
  title?: string;
  app: string;
  interview: string;
  online: boolean;
  mode: string;
  unreadFromServer?: boolean;
  messages: ChatMessage[];
};

const formatFileSize = (bytes: number): string =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} ko`
    : `${(bytes / 1048576).toFixed(1)} Mo`;

export const messagingApi = {
  async getConversations(archived = false): Promise<any[]> {
    const res = await apiClient.get<any>(
      '/conversations/',
      { archived: String(archived) },
      { auth: true },
    );
    return Array.isArray(res) ? res : res.results || [];
  },

  async getMessages(convId: string): Promise<any[]> {
    const res = await apiClient.get<any[]>(`/conversations/${convId}/messages/`, {}, { auth: true });
    return Array.isArray(res) ? res : (res as any)?.results || [];
  },

  async sendMessage(id: string, text: string): Promise<any> {
    return apiClient.post(`/conversations/${id}/messages/`, { body: text }, { auth: true });
  },

  /** Envoie une vraie pièce jointe (multipart) au backend ; le fichier est stocké côté serveur. */
  async sendFile(id: string, file: { uri: string; name: string; mimeType?: string | null; file?: Blob }, body = ''): Promise<any> {
    const form = new FormData();
    if (body) form.append('body', body);
    form.append('file', fileField(file) as unknown as Blob, file.name);
    return apiClient.upload(`/conversations/${id}/messages/`, form, { auth: true, timeoutMs: 60000 });
  },

  async getConversationDetail(id: string): Promise<any> {
    return apiClient.get(`/conversations/${id}/`, {}, { auth: true });
  },

  async markRead(id: string): Promise<void> {
    return apiClient.post(`/conversations/${id}/read/`, {}, { auth: true });
  },

  async toggleFlag(id: string, action: 'archive' | 'mute', value = true): Promise<void> {
    return apiClient.patch(`/conversations/${id}/`, { [action === 'archive' ? 'archived' : 'muted']: value }, { auth: true });
  },

  /** Signale un recruteur / une conversation à l'équipe (facultatif : bloquer la conversation). */
  async report(
    id: string,
    reason: 'spam' | 'harassment' | 'scam' | 'inappropriate' | 'other' = 'other',
    detail = '',
    block = false,
  ): Promise<void> {
    return apiClient.post(`/conversations/${id}/report/`, { reason, detail, block }, { auth: true });
  },
};

let backendThreads: Thread[] = [];
let hasSyncedMessages = false;

function mapBackendMessage(m: any): ChatMessage {
  const time = m.created_at ? String(m.created_at).slice(11, 16) : '';
  const att = m.attachment
    ? {
        name: String(m.attachment.name || 'Pièce jointe'),
        size: typeof m.attachment.size === 'number' ? formatFileSize(m.attachment.size) : '',
        kind: attachmentKind(String(m.attachment.name || ''), String(m.attachment.mime_type || '')) || 'doc',
        url: m.attachment.url ? String(m.attachment.url) : undefined,
      }
    : undefined;
  return {
    from: m.mine ? 'me' : 'them',
    time,
    text: m.body ? String(m.body) : undefined,
    attachment: att,
  };
}

let messagesSyncVersion = 0;

export async function syncMessagesFromBackend() {
  const version = ++messagesSyncVersion;
  if (!isSignedIn()) {
    backendThreads = [];
    hasSyncedMessages = false;
    feed.changed();
    return;
  }
  try {
    const list = await messagingApi.getConversations();
    if (version !== messagesSyncVersion || !isSignedIn()) return;
    hasSyncedMessages = true;
    const prevById = Object.fromEntries(backendThreads.map((t) => [t.id, t]));
    backendThreads = (list || []).map((c: any) => {
      const id = String(c.id);
      const comp = typeof c.company === 'object' && c.company !== null ? c.company : {};
      const job = typeof c.job === 'object' && c.job !== null ? c.job : {};
      const compName = comp.name || 'Entreprise';
      const compKey = comp.slug || compName.toLowerCase().replace(/[^a-z0-9]/g, '');
      const jobId = job.id || (typeof c.job === 'string' ? c.job : '');
      const jobTitle = job.title || 'Offre d’emploi';
      const lastPreview = c.last_message_preview || '';
      const lastTime = c.last_message_at ? c.last_message_at.slice(11, 16) : '';
      const existing = prevById[id];
      return {
        id,
        company: compKey,
        companyName: compName,
        companyLogo: comp.logo_url || undefined,
        companyPhone: comp.phone || undefined,
        job: jobId,
        title: jobTitle,
        app: c.application_id || '',
        interview: '',
        mode: 'Hybride',
        online: false,
        unreadFromServer: Boolean(c.unread),
        messages:
          existing && existing.messages.length > 1
            ? existing.messages
            : lastPreview
              ? [{ from: 'them' as const, time: lastTime || 'Récemment', text: lastPreview }]
              : [],
      };
    });
    feed.changed();
  } catch (err) {
    if (__DEV__) console.log('[messages] Backend sync skipped (offline or guest):', (err as Error)?.message);
  }
}

/** Loads the real full message history of a conversation from GET /api/v1/conversations/<id>/messages/. */
export async function loadThreadMessages(id: string): Promise<void> {
  if (!isSignedIn() || !id) return;
  try {
    const raw = await messagingApi.getMessages(id);
    const mapped = (raw || []).map(mapBackendMessage);
    backendThreads = backendThreads.map((t) =>
      t.id === id ? { ...t, messages: mapped, unreadFromServer: false } : t,
    );
    store.set(`chat:${id}`, []);
    feed.changed();
  } catch (err) {
    if (__DEV__) console.warn('[messages] Failed to load thread messages:', (err as Error)?.message);
  }
}

function activeThreads(): Thread[] {
  if (!isSignedIn() || !hasSyncedMessages) return [];
  return backendThreads;
}

export function threadById(id: string): Thread | undefined {
  return activeThreads().find((t) => t.id === id);
}

/** Thread messages + optimistic messages not yet confirmed by server refresh. */
export const messagesOf = (t: Thread): ChatMessage[] => [
  ...t.messages,
  ...store.get<ChatMessage[]>(`chat:${t.id}`, []),
];

export const isUnread = (t: Thread) => {
  if (store.get<string[]>('chatRead', []).includes(t.id)) return false;
  if (typeof t.unreadFromServer === 'boolean') return t.unreadFromServer;
  return t.messages.length > 0 && t.messages[t.messages.length - 1].from === 'them';
};

export const unreadCount = () => activeThreads().filter(isUnread).length;

export type ThreadState = { thread: Thread; messages: ChatMessage[]; unread: boolean };
const feed = liveSource(() => {
  const threads: ThreadState[] = activeThreads().map((t) => ({
    thread: t,
    messages: messagesOf(t),
    unread: isUnread(t),
  }));
  return {
    unread: threads.filter((s) => s.unread).length,
    threads,
    byId: Object.fromEntries(threads.map((s) => [s.thread.id, s])) as Record<string, ThreadState>,
  };
});

/**
 * Threads, their messages and the unread count, re-rendering the caller when a thread is read or a message is
 * written.
 */
export const useMessages = feed.use;

export function markRead(id: string) {
  const read = store.get<string[]>('chatRead', []);
  if (!read.includes(id)) {
    store.set('chatRead', [...read, id]);
    feed.changed();
  }
  messagingApi.markRead(id).catch(() => {});
}

/** Plain text of a message. */
export const plainText = (m: ChatMessage) =>
  m.attachment ? `📎 ${m.attachment.name}` : (m.text ?? (m.html ?? '').replace(/<[^>]+>/g, ''));

const nowTime = () => {
  const n = new Date();
  return `${String(n.getHours()).padStart(2, '0')}:${String(n.getMinutes()).padStart(2, '0')}`;
};

export const ATTACH_MAX = 10 * 1024 * 1024;
export function attachmentKind(name: string, mime: string) {
  if (/^image\//.test(mime)) return 'image';
  if (/pdf/.test(mime) || /\.pdf$/i.test(name)) return 'pdf';
  if (/word|document/.test(mime) || /\.docx?$/i.test(name)) return 'doc';
  return '';
}

export function sendAttachment(id: string, file: { uri: string; name: string; size: number; mimeType?: string; file?: Blob }) {
  const size = formatFileSize(file.size);
  const attachment = { name: file.name, size, kind: attachmentKind(file.name, file.mimeType ?? '') || 'doc' };
  store.set(`chat:${id}`, [
    ...store.get<ChatMessage[]>(`chat:${id}`, []),
    { from: 'me', time: nowTime(), attachment, local: true },
  ]);
  feed.changed();
  messagingApi
    .sendFile(id, { uri: file.uri, name: file.name, mimeType: file.mimeType, file: file.file })
    .then(() => loadThreadMessages(id))
    .catch((err) => {
      if (__DEV__) console.warn('[messages] Échec de l’envoi de la pièce jointe :', err);
    });
}

/* Archiver / couper les notifications d'une conversation */
export const chatArchived = () => store.get<string[]>('chatArchived', []);
export const isArchived = (id: string) => chatArchived().includes(id);
export function toggleArchived(id: string) {
  const r = store.toggleInList('chatArchived', id, []);
  feed.changed();
  messagingApi.toggleFlag(id, 'archive', r.includes(id)).catch(() => {});
  return r;
}

export const chatMuted = () => store.get<string[]>('chatMuted', []);
export const isMuted = (id: string) => chatMuted().includes(id);
export function toggleMuted(id: string) {
  const r = store.toggleInList('chatMuted', id, []);
  feed.changed();
  messagingApi.toggleFlag(id, 'mute', r.includes(id)).catch(() => {});
  return r;
}

/** Text runs of a message: [text, bold?]. */
export function textRuns(m: ChatMessage): [string, boolean][] {
  if (m.text !== undefined) return [[m.text, false]];
  return (m.html ?? '')
    .split(/(<b[^>]*>.*?<\/b>)/)
    .filter(Boolean)
    .map((part) => (part.startsWith('<b') ? [part.replace(/<[^>]+>/g, ''), true] : [part, false]));
}

export function send(id: string, text: string) {
  const now = new Date();
  const time = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const trimmed = text.slice(0, 2000);
  store.set(`chat:${id}`, [...store.get<ChatMessage[]>(`chat:${id}`, []), { from: 'me', time, text: trimmed, local: true }]);
  feed.changed();

  messagingApi
    .sendMessage(id, trimmed)
    .then(() => loadThreadMessages(id))
    .catch((err) => {
      if (__DEV__) console.warn('[messages] Error sending message to backend:', err);
    });
}
