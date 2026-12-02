/**
 * Console spaces (prototype frontend/js/components/console.js): Kenno Recruit (company) and Kenno Admin (platform) —
 * sidebar entries [key, label, icon, badge?], search placeholder, account shown in the top bar.
 */
import type { IconName } from '@/shared/ui';

export type Space = 'recruit' | 'admin';
export type NavItem = [key: string, label: string, icon: IconName, badge?: number];

export const RECRUIT_NAV: NavItem[] = [
  ['dashboard', 'Dashboard', 'house'],
  ['jobs', 'Jobs', 'briefcase-business'],
  ['candidates', 'Candidates', 'users', 24],
  ['pipeline', 'Pipeline', 'kanban'],
  ['interviews', 'Interviews', 'calendar-days', 3],
  ['offers', 'Offers', 'file-text'],
  ['hiring', 'Hiring', 'user-check'],
  ['talent-pool', 'Talent Pool', 'star'],
  ['messages', 'Messages', 'message-square', 5],
  ['analytics', 'Analytics', 'chart-column'],
  ['team', 'Team', 'users-round'],
  ['company', 'Company Profile', 'building-2'],
  ['career-page', 'Career Page', 'globe'],
  ['settings', 'Settings', 'settings'],
];

export const ADMIN_NAV: NavItem[] = [
  ['overview', 'Overview', 'house'],
  ['companies', 'Companies', 'building-2', 12],
  ['jobs', 'Jobs', 'briefcase-business', 28],
  ['candidates', 'Candidates', 'users', 43],
  ['moderation', 'Moderation', 'shield-check', 7],
  ['reports', 'Reports', 'chart-column'],
  ['users', 'Users & Access', 'user-cog'],
  ['billing', 'Payments & Billing', 'credit-card'],
  ['health', 'System Health', 'activity'],
  ['settings', 'Settings', 'settings'],
];

export const SPACES: Record<Space, { base: string; nav: NavItem[]; search: string; account: [name: string, role: string]; accent: string }> = {
  recruit: { base: '/recruit', nav: RECRUIT_NAV, search: 'Search candidates, jobs, or keywords...', account: ['Kenno Tech', 'Recruiter'], accent: '#FECE1D' },
  admin: { base: '/admin', nav: ADMIN_NAV, search: 'Search companies, jobs, candidates, or keywords...', account: ['Admin', 'Kenno Admin'], accent: '#13235B' },
};

/** « Demo: switch space » menu of the account button. */
export const SPACE_LINKS: [href: string, label: string, icon: IconName][] = [
  // Les espaces recruteur et admin sont désormais des applis web Django (/recruteur, /console), hors de l'app mobile.
  ['/accueil', 'Kenno Jobboard (candidate)', 'user-round'],
];
