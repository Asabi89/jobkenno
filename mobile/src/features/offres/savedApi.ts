import { apiClient } from '@/shared/api';

export type BackendSavedJob = {
  id: string;
  job: string;
  job_detail?: {
    id: string;
    title: string;
    short?: string;
    company_name: string;
    location: string;
    contract: string;
    salary?: string;
    salary_min?: number;
    salary_max?: number;
    skills_required?: string[];
    created_at: string;
  };
  archived: boolean;
  created_at: string;
};

export type BackendAlert = {
  id: string;
  label: string;
  keywords?: string;
  filters: Record<string, unknown>;
  frequency: 'daily' | 'weekly' | 'instant';
  active: boolean;
  last_run_at?: string | null;
  created_at: string;
};

export const savedApi = {
  async getSavedJobs(): Promise<BackendSavedJob[]> {
    const res = await apiClient.get<BackendSavedJob[] | { results: BackendSavedJob[] }>('/me/saved-jobs/', undefined, { auth: true });
    return Array.isArray(res) ? res : res.results || [];
  },

  async saveJob(jobId: string): Promise<BackendSavedJob> {
    return apiClient.post<BackendSavedJob>('/me/saved-jobs/', { job_id: jobId }, { auth: true });
  },

  async deleteSavedJob(id: string): Promise<void> {
    return apiClient.delete(`/me/saved-jobs/${id}/`, { auth: true });
  },

  async getAlerts(): Promise<BackendAlert[]> {
    const res = await apiClient.get<BackendAlert[] | { results: BackendAlert[] }>('/me/saved-searches/', undefined, { auth: true });
    return Array.isArray(res) ? res : res.results || [];
  },

  async createAlert(data: { label: string; keywords?: string; filters?: Record<string, unknown>; frequency?: string }): Promise<BackendAlert> {
    return apiClient.post<BackendAlert>('/me/saved-searches/', data, { auth: true });
  },

  async updateAlert(id: string, data: Partial<BackendAlert>): Promise<BackendAlert> {
    return apiClient.patch<BackendAlert>(`/me/saved-searches/${id}/`, data, { auth: true });
  },

  async deleteAlert(id: string): Promise<void> {
    return apiClient.delete(`/me/saved-searches/${id}/`, { auth: true });
  },

  /** Recherches enregistrées du candidat (onglet Favoris › Recherches). */
  async getSavedSearches(): Promise<BackendSavedSearch[]> {
    const res = await apiClient.get<BackendSavedSearch[] | { results: BackendSavedSearch[] }>(
      '/me/saved-searches/',
      { auth: true }
    );
    return Array.isArray(res) ? res : res.results || [];
  },

  async deleteSavedSearch(id: string): Promise<void> {
    return apiClient.delete(`/me/saved-searches/${id}/`, { auth: true });
  },

  /** Entreprises suivies (CompanyRelation kind=follow). */
  async getFollowedCompanies(): Promise<BackendCompanyRelation[]> {
    const res = await apiClient.get<BackendCompanyRelation[] | { results: BackendCompanyRelation[] }>(
      '/me/company-relations/?kind=follow',
      { auth: true }
    );
    return Array.isArray(res) ? res : res.results || [];
  },

  async unfollowCompany(relationId: string): Promise<void> {
    return apiClient.delete(`/me/company-relations/${relationId}/`, { auth: true });
  },

  /** Suivre une entreprise : par slug si connue de la plateforme, sinon par nom libre. */
  async followCompany(opts: { companySlug?: string | null; name: string }): Promise<BackendCompanyRelation> {
    const body = opts.companySlug
      ? { kind: 'follow', company: opts.companySlug }
      : { kind: 'follow', external_name: opts.name };
    return apiClient.post<BackendCompanyRelation>('/me/company-relations/', body, { auth: true });
  },
};

export type BackendSavedSearch = {
  id: string;
  label: string;
  query?: Record<string, unknown> | string;
  new_count?: number;
  frequency?: string;
  created_at: string;
};

export type BackendCompanyRelation = {
  id: string;
  kind: 'follow' | 'hide';
  company?: string | null;
  company_name: string;
  created_at: string;
};
