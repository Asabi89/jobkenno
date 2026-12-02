import { apiClient, type PaginatedResponse } from '@/shared/api';
import type { BackendJob } from '../offres/api';

export type ApplicationStatus =
  | 'sent'
  | 'in_progress'
  | 'interview'
  | 'rejected'
  | 'withdrawn'
  | 'external_pending';

export type ApplicationEvent = {
  id: string;
  label: string;
  detail?: string;
  created_at: string;
};

export type BackendApplication = {
  id: string;
  job: BackendJob;
  status: ApplicationStatus;
  stage?: string;
  sent_at: string;
  created_at: string;
};

export type BackendApplicationDetail = BackendApplication & {
  cv?: string | null;
  letter?: string;
  answers?: Record<string, any>;
  visible?: boolean;
  note?: string;
  events?: ApplicationEvent[];
};

export type ApplicationDraftData = {
  cv?: string | null;
  letter?: string;
  answers?: Record<string, any>;
  visible?: boolean;
  updated_at?: string;
};

export type ApplyPayload = {
  cv?: string | null;
  letter?: string;
  answers?: Record<string, any>;
  visible?: boolean;
};

export const candidaturesApi = {
  /** Liste des candidatures du candidat connecté */
  async getApplications(status?: string): Promise<BackendApplication[]> {
    const endpoint = status ? `/applications/?status=${encodeURIComponent(status)}` : '/applications/';
    const res = await apiClient.get<BackendApplication[] | PaginatedResponse<BackendApplication>>(endpoint, undefined, { auth: true });
    return Array.isArray(res) ? res : res.results || [];
  },

  /** Détail complet d'une candidature */
  async getApplication(id: string): Promise<BackendApplicationDetail> {
    return apiClient.get<BackendApplicationDetail>(`/applications/${id}/`, undefined, { auth: true });
  },

  /** Récupère le brouillon pour une offre */
  async getDraft(jobId: string): Promise<ApplicationDraftData> {
    return apiClient.get<ApplicationDraftData>(`/applications/drafts/${jobId}/`, undefined, { auth: true });
  },

  /** Sauvegarde partielle ou totale du brouillon d'une candidature */
  async saveDraft(jobId: string, data: Partial<ApplicationDraftData>): Promise<ApplicationDraftData> {
    return apiClient.patch<ApplicationDraftData>(`/applications/drafts/${jobId}/`, data, { auth: true });
  },

  /** Envoi officiel de la candidature vers l'ATS du recruteur */
  async apply(
    jobId: string,
    data?: ApplyPayload
  ): Promise<{ detail: string; application: BackendApplicationDetail; external_url?: string }> {
    if (data && Object.keys(data).length > 0) {
      await this.saveDraft(jobId, data);
    }
    const res = await apiClient.post<BackendApplicationDetail>('/applications/', { job_id: jobId }, { auth: true });
    return { detail: 'Candidature transmise', application: res };
  },

  /** Démarre le suivi d'une candidature externe (redirection ATS) */
  async startExternal(jobId: string): Promise<BackendApplicationDetail> {
    return apiClient.post<BackendApplicationDetail>('/applications/external/', { job_id: jobId }, { auth: true });
  },

  /** Confirme qu'une candidature externe a bien été envoyée sur le site recruteur */
  async confirmExternal(id: string): Promise<BackendApplicationDetail> {
    return apiClient.post<BackendApplicationDetail>(`/applications/${id}/confirm/`, {}, { auth: true });
  },

  /** Abandonne le suivi d'une candidature externe non finalisée */
  async discardExternal(id: string): Promise<void> {
    return apiClient.post(`/applications/${id}/discard/`, {}, { auth: true });
  },

  /** Retrait d'une candidature par le candidat */
  async withdraw(id: string, reason = 'other'): Promise<{ detail: string }> {
    return apiClient.post(`/applications/${id}/withdraw/`, { reason }, { auth: true });
  },

  /** Relance polie du recruteur */
  async relaunch(id: string, message = ''): Promise<{ detail: string }> {
    return apiClient.post(`/applications/${id}/relaunch/`, { message }, { auth: true });
  },

  /** Mise à jour de la note privée du candidat */
  async updateNote(id: string, note: string): Promise<BackendApplicationDetail> {
    return apiClient.patch<BackendApplicationDetail>(`/applications/${id}/note/`, { candidate_note: note }, { auth: true });
  },
};
