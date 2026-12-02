/**
 * Candidate interviews — synchronised with Django backend /api/v1/interviews/
 * when signed in. Never falls back to mock/demo data.
 */
import { apiClient } from '@/shared/api';
import { saveTextFile } from '@/shared/files';
import { isSignedIn } from '@/shared/session';
import { store } from '@/shared/storage';

import { liveSource } from './live';

export type InterviewStatus = 'confirmed' | 'upcoming' | 'done' | 'cancelled';

export type Interview = {
  id: string;
  company: string;
  companyName?: string;
  companyLogo?: string | any;
  title: string;
  date: string;
  time: string;
  place: string;
  online: boolean;
  videoUrl?: string;
  status: InterviewStatus;
  app?: string;
};

let backendInterviews: Interview[] = [];
let hasSyncedInterviews = false;

export const interviewsApi = {
  async getInterviews(filter = 'all'): Promise<Interview[]> {
    const when = filter === 'upcoming' ? 'upcoming' : filter === 'done' ? 'past' : filter === 'cancelled' ? 'cancelled' : undefined;
    const res = await apiClient.get<any[] | { results: any[] }>('/interviews/', when ? { when } : undefined, { auth: true });
    const list = Array.isArray(res) ? res : res.results || [];
    return list.map((b: any) => {
      const job = b.job || {};
      const companyObj = job.company || {};
      const compName = companyObj.name || b.company || job.company_name || 'Entreprise';
      const compKey = companyObj.id || compName.toLowerCase().replace(/[^a-z0-9]/g, '');
      return {
        id: String(b.id),
        company: compKey,
        companyName: compName,
        companyLogo: companyObj.logo || undefined,
        title: b.title || job.title || 'Entretien',
        date: b.starts_at ? b.starts_at.slice(0, 10) : '',
        time: b.starts_at ? `${b.starts_at.slice(11, 16)} (${b.duration_minutes || 45} min)` : '',
        place: b.location || (b.mode === 'video' ? 'En ligne (Visio)' : 'Sur site'),
        online: b.mode === 'video' || b.mode === 'visio',
        videoUrl: b.video_url || undefined,
        status: (b.status === 'cancelled' ? 'cancelled' : b.status === 'completed' || b.status === 'done' ? 'done' : 'upcoming') as InterviewStatus,
        app: b.application_id || b.application,
      };
    });
  },

  async cancel(id: string): Promise<void> {
    return apiClient.post(`/interviews/${id}/cancel/`, {}, { auth: true });
  },

  async reschedule(id: string, note?: string): Promise<void> {
    return apiClient.post(`/interviews/${id}/reschedule/`, { note }, { auth: true });
  },
};

let interviewsSyncVersion = 0;

export async function syncInterviewsFromBackend() {
  const version = ++interviewsSyncVersion;
  if (!isSignedIn()) {
    backendInterviews = [];
    hasSyncedInterviews = false;
    feed.changed();
    return;
  }
  try {
    const list = await interviewsApi.getInterviews();
    if (version !== interviewsSyncVersion || !isSignedIn()) return;
    hasSyncedInterviews = true;
    backendInterviews = list || [];
    feed.changed();
  } catch (err) {
    if (__DEV__) console.log('[interviews] Backend sync skipped (offline or guest):', (err as Error)?.message);
  }
}

/** Interviews from the backend with optimistic local cancellations applied. */
export function interviews(): Interview[] {
  if (!isSignedIn() || !hasSyncedInterviews) return [];
  const cancelled = store.get<string[]>('itwCancelled', []);
  return backendInterviews.map((i) => (cancelled.includes(i.id) ? { ...i, status: 'cancelled' } : i));
}

const feed = liveSource(interviews);
/** Re-renders the caller when interviews sync or an interview is cancelled. */
export const useInterviews = feed.use;

export const isUpcoming = (i: Interview) => i.status === 'confirmed' || i.status === 'upcoming';
export const companyNameOf = (i: Interview) => i.companyName || 'Entreprise';

export function cancelInterview(id: string) {
  store.set('itwCancelled', [...new Set([...store.get<string[]>('itwCancelled', []), id])]);
  feed.changed();
  interviewsApi.cancel(id).catch((err) => {
    if (__DEV__) console.warn('[interviews] Cancel backend error:', err);
  });
}

const DAYS = ['dim', 'lun', 'mar', 'mer', 'jeu', 'ven', 'sam'];
const MONTHS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

/** « Mer. 29 oct. 2024 » — without relying on Intl on Android. */
export function longDate(iso: string) {
  const [y, m, d] = (iso || '2026-10-30').split('-').map(Number);
  const day = DAYS[new Date(y, m - 1, d, 12).getDay()] || 'ven';
  return `${day.charAt(0).toUpperCase()}${day.slice(1)}. ${d} ${MONTHS[m - 1] || 'oct.'} ${y}`;
}

function icsText(i: Interview) {
  const [start, end] = (i.time || '10:00 - 10:45').split(' - ').map((t) => t.replace(':', ''));
  const day = (i.date || '20261030').replaceAll('-', '');
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Kenno//Entretiens//FR',
    'BEGIN:VEVENT',
    `UID:${i.id}@kenno.fr`,
    `DTSTART:${day}T${start || '1000'}00`,
    `DTEND:${day}T${end || '1045'}00`,
    `SUMMARY:Entretien ${companyNameOf(i)} – ${i.title}`,
    `LOCATION:${i.place}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
}

/** .ics file of an interview (works with every calendar app). Resolves false if not shared. */
export function downloadIcs(i: Interview, filename = `entretien-${i.company}.ics`) {
  return saveTextFile(filename, icsText(i), 'text/calendar', { uti: 'com.apple.ical.ics', dialogTitle: 'Ajouter à mon agenda' });
}
