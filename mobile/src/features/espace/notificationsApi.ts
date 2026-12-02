import { apiClient, type PaginatedResponse } from '@/shared/api';

export type BackendNotification = {
  id: string;
  type: 'APPLICATION' | 'INTERVIEW' | 'MESSAGE' | 'OFFER' | 'ALERT' | 'TIP' | 'SYSTEM' | string;
  title: string;
  text: string;
  link?: string;
  read: boolean;
  created_at: string;
};

export const notificationsApi = {
  async getNotifications(type?: string): Promise<BackendNotification[]> {
    const endpoint =
      type && type !== 'toutes'
        ? `/notifications/?type=${encodeURIComponent(type.toUpperCase())}`
        : '/notifications/';
    const res = await apiClient.get<BackendNotification[] | PaginatedResponse<BackendNotification>>(
      endpoint,
      { auth: true }
    );
    return Array.isArray(res) ? res : res.results || [];
  },

  async markAsRead(ids?: string[]): Promise<{ detail: string; count: number }> {
    return apiClient.post(
      '/notifications/read/',
      ids && ids.length > 0 ? { ids } : {},
      { auth: true }
    );
  },
};
