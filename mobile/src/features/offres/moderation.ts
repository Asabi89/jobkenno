/**
 * Offres signalées & entreprises masquées (prototype jobs.js, 24/10/2026). Gardé sur l'appareil (démo).
 * `visibleJobs` retire ces offres des listes (Accueil, Rechercher) ; la gestion se fait dans Paramètres.
 */
import { store } from '@/shared/storage';

export const REPORT_REASONS = [
  'Offre frauduleuse ou arnaque',
  'Fausse offre / entreprise inexistante',
  'Contenu discriminatoire',
  'Offre déjà pourvue ou expirée',
  'Doublon ou spam',
  'Autre',
];

export type Report = { id: string; reason: string; date: string };

export const reportedJobs = () => store.get<Report[]>('reportedJobs', []);
export const isReported = (id: string) => reportedJobs().some((r) => r.id === id);
export function reportJob(id: string, reason: string, detail?: string) {
  if (isReported(id)) return;
  store.set('reportedJobs', [...reportedJobs(), { id, reason, date: new Date().toISOString().slice(0, 10) }]);
  // Transmission réelle du signalement à l'équipe (back-office modération). Échec silencieux : le repli local
  // garde l'offre masquée côté candidat quoi qu'il arrive.
  const code = reportReasonCode(reason);
  // Le motif « Autre » exige un détail côté API : on y reporte le libellé choisi par le candidat.
  void import('./api').then(({ jobsApi }) => jobsApi.reportJob(id, code, detail || (code === 'other' ? reason : ''))).catch(() => {});
}

/** Les libellés affichés → codes attendus par l'API (JobReport.Reason). */
function reportReasonCode(label: string): string {
  const l = label.toLowerCase();
  if (l.includes('arnaque') || l.includes('fraud')) return 'scam';
  if (l.includes('discrimin')) return 'discrimination';
  if (l.includes('doublon') || l.includes('spam')) return 'duplicate';
  if (l.includes('fausse') || l.includes('inexistante') || l.includes('expir') || l.includes('pourvue') || l.includes('trompeu')) return 'fake';
  return 'other';
}
export const unreportJob = (id: string) => store.set('reportedJobs', reportedJobs().filter((r) => r.id !== id));

export const hiddenCompanies = () => store.get<string[]>('hiddenCompanies', []);
export const isCompanyHidden = (companyId: string) => hiddenCompanies().includes(companyId);
export const toggleHiddenCompany = (companyId: string) => store.toggleInList('hiddenCompanies', companyId, []);

/** Jobs not from a hidden company and not reported — for the listings (Accueil, Rechercher). */
export function visibleJobs<T extends { id: string; company: string }>(list: T[]): T[] {
  const hidden = hiddenCompanies();
  const reported = new Set(reportedJobs().map((r) => r.id));
  return list.filter((j) => !hidden.includes(j.company) && !reported.has(j.id));
}
