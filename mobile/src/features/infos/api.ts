import { apiClient } from '@/shared/api';

export type FaqItem = {
  id: string;
  question: string;
  answer: string;
  topic?: string;
  audience?: string;
};

export type LegalDoc = {
  slug: string;
  version: string;
  title: string;
  sections: Array<{ title: string; body?: string; items?: string[] }>;
  published_at?: string;
  requires_acceptance?: boolean;
  accepted?: boolean | null;
};

export type TicketPayload = {
  name: string;
  email: string;
  topic: 'question' | 'bug' | 'data' | 'recruiter' | 'other' | string;
  subject?: string;
  message: string;
};

export type TicketResponse = {
  id: string;
  reference: string;
  topic: string;
  subject: string;
  status: string;
  created_at: string;
};

export type SupportContact = {
  email?: string | null;
  phone?: string | null;
  hours?: string | null;
  chat?: boolean;
};

export const supportApi = {
  async getContact(): Promise<SupportContact> {
    return apiClient.get<SupportContact>('/support/contact/', {}, { auth: false });
  },

  async getFaq(q?: string): Promise<FaqItem[]> {
    const params: Record<string, string> = { audience: 'candidate' };
    if (q) params.q = q;
    const res = await apiClient.get<FaqItem[] | { results: FaqItem[] }>('/support/faq/', params, { auth: false });
    return Array.isArray(res) ? res : (res as any)?.results || [];
  },

  async sendTicket(data: TicketPayload): Promise<TicketResponse> {
    return apiClient.post<TicketResponse>('/support/tickets/', data, { auth: false });
  },

  async getLegalDocument(slug: 'conditions' | 'confidentialite'): Promise<LegalDoc> {
    return apiClient.get<LegalDoc>(`/support/legal/${slug}/`, {}, { auth: false });
  },

  async acceptLegalDocument(slug: string): Promise<void> {
    return apiClient.post(`/support/legal/${slug}/accept/`, {}, { auth: true });
  },
};

