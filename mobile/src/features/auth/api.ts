/**
 * Accès (§ 3.1) : inscription candidat ou recruteur, connexion, vérification de l'e-mail, mot de passe oublié,
 * OAuth (Google / Apple / LinkedIn vérifiés par le serveur). Chaque réponse de connexion ouvre la session.
 */
import { api, queryClient, type Schema } from '@/shared/api';
import { SESSION_KEY, signIn, signOut, syncSessionUserToStore, type SessionUser } from '@/shared/session';

type Tokens = Schema<'Tokens'>;
export type RegisterInput = Schema<'RegisterRequest'>;
export type OAuthInput = Schema<'OAuthRequest'>;
export type OAuthProvider = 'google' | 'apple' | 'linkedin';

async function open(res: Tokens, remember = true) {
  await signIn({ access: res.access, refresh: res.refresh, user: res.user }, { remember });
  return res.user;
}

export const authApi = {
  async login(email: string, password: string, remember = true): Promise<SessionUser> {
    // timeout large : la 1re connexion d'un ancien compte re-hache le mot de passe (vérif PBKDF2 lente) avant de passer à Argon2.
    return open(await api.post<Tokens>('/auth/login/', { email, password }, { auth: false, timeoutMs: 45000 }), remember);
  },

  async register(input: RegisterInput): Promise<SessionUser> {
    return open(await api.post<Tokens>('/auth/register/', input, { auth: false }));
  },

  /** OAuth : `id_token` (Google, Apple) ou `code` + `redirect_uri` (+ PKCE) pour LinkedIn. */
  async oauth(provider: OAuthProvider, input: OAuthInput): Promise<{ user: SessionUser; created: boolean }> {
    const res = await api.post<Tokens>(`/auth/oauth/${provider}/`, input, { auth: false });
    return { user: await open(res), created: Boolean(res.created) };
  },

  logout: signOut,

  /** Code à 6 chiffres envoyé à l'inscription ; la session doit être ouverte. */
  async verifyEmail(code: string): Promise<SessionUser> {
    const user = await api.post<SessionUser>('/auth/verify-email/', { code });
    syncSessionUserToStore(user);
    queryClient.setQueryData(SESSION_KEY, user);
    return user;
  },

  resendVerification: () => api.post<void>('/auth/verify-email/resend/'),

  /**
   * Changer d'adresse : non vérifiée → remplacée tout de suite (`verify`, nouveau code) ; vérifiée → mot de
   * passe exigé, code envoyé à la nouvelle adresse puis `confirmEmailChange` (`confirm`).
   */
  async changeEmail(email: string, password = ''): Promise<'verify' | 'confirm'> {
    const res = await api.post<Schema<'EmailChangeStarted'>>('/auth/email/change/', { email, password });
    syncSessionUserToStore(res.user);
    queryClient.setQueryData(SESSION_KEY, res.user);
    return res.next;
  },

  async confirmEmailChange(code: string): Promise<SessionUser> {
    const user = await api.post<SessionUser>('/auth/email/confirm/', { code });
    syncSessionUserToStore(user);
    queryClient.setQueryData(SESSION_KEY, user);
    return user;
  },

  /** Ne révèle jamais si un compte existe : la réponse est la même dans tous les cas. */
  forgotPassword: (email: string) => api.post<void>('/auth/password/forgot/', { email }, { auth: false }),

  /** Code reçu + nouveau mot de passe : ouvre directement la session. */
  async resetPassword(email: string, code: string, newPassword: string): Promise<SessionUser> {
    return open(await api.post<Tokens>('/auth/password/reset/', { email, code, new_password: newPassword },
      { auth: false }));
  },

  async changePassword(currentPassword: string, newPassword: string): Promise<SessionUser> {
    return open(await api.post<Tokens>('/auth/password/change/',
      { current_password: currentPassword, new_password: newPassword }));
  },
};
