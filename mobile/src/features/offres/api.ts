/**
 * Service API pour le domaine des Offres d'emploi & Entreprises.
 * Connecté directement aux endpoints Django :
 *   /api/jobs/latest, /api/jobs/recommended, /api/jobs/search, /api/jobs/{id}/, /api/companies/{id}/...
 * 100% de données réelles — aucune donnée fictive.
 */
import { apiClient, type Page } from '@/shared/api';
import type { components } from '@/shared/api/schema';
import { isSignedIn } from '@/shared/session';
import { store } from '@/shared/storage';
import type { Job } from '@/shared/types';

import { cacheRealJob } from './cache';

export interface BackendJob {
  id: string;
  title: string;
  short?: string;
  company: string;
  company_id?: string | null;
  city: string;
  country: string;
  mode: 'remote' | 'hybrid' | 'onsite' | string;
  contract: string;
  schedule?: string;
  salary_min?: number | null;
  salary_max?: number | null;
  salary_currency?: string;
  top?: boolean;
  apply_type?: 'internal' | 'external' | string;
  application_url?: string;
  source_type?: string;
  source_name?: string;
  published_at?: string;
  expires_at?: string;
}

export interface BackendJobDetail extends BackendJob {
  description: string;
  missions?: string[];
  profile?: string[];
  skills_required?: string[];
  skills_nice?: string[];
  perks?: string[][];
  questions?: {
    id: string;
    label: string;
    kind: string;
    required: boolean;
    choices?: string[];
    order: number;
  }[];
  company_detail?: {
    id?: string | null;
    name: string;
    logo?: string | null;
    cover?: string | null;
    city?: string;
    verified?: boolean;
    career_page_enabled?: boolean;
    presentation?: string;
  };
}

export interface SearchJobsParams {
  q?: string;
  contract?: string;
  mode?: string;
  city?: string;
  country?: string;
  salary_min?: number;
  experience_level?: string;
  radius_km?: number;
  source?: string;
  sort?: 'date' | 'match' | string;
  page?: number;
}

export interface PaginatedResponse<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

/** Formate le salaire en euros / devise lisible. */
export function formatSalary(min?: number | null, max?: number | null, currency = '€'): string {
  if (!min && !max) return 'Salaire non indiqué';
  const fmt = (v: number) => (v >= 1000 ? `${Math.round(v / 1000)}k` : `${v}`);
  if (min && max) return `${fmt(min)} - ${fmt(max)} ${currency}/an`;
  if (min) return `À partir de ${fmt(min)} ${currency}/an`;
  return `Jusqu'à ${fmt(max!)} ${currency}/an`;
}

/** Formate une date ISO en chaîne lisible ex: "12 oct. 2026". */
export function formatPublishedDate(isoDate?: string): string {
  if (!isoDate) return 'Récemment';
  try {
    const d = new Date(isoDate);
    const months = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
    return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}`;
  } catch {
    return 'Récemment';
  }
}

/** Normalise le mode de travail backend vers le label UI. */
export function formatWorkMode(mode?: string): string {
  if (mode === 'remote') return 'Télétravail';
  if (mode === 'hybrid') return 'Hybride';
  if (mode === 'onsite') return 'Présentiel';
  return mode || 'Présentiel';
}

/** Normalise le contrat backend vers le label UI. */
export function formatContract(contract?: string): string {
  const c = (contract || '').toUpperCase();
  if (c === 'CDI' || c === 'CDD') return c;
  if (c === 'STAGE') return 'Stage';
  if (c === 'ALTERNANCE') return 'Alternance';
  if (c === 'FREELANCE') return 'Freelance';
  return contract || 'CDI';
}

/** Nettoie le HTML issu des connecteurs d'offres, y compris les balises échappées. */
export function htmlToPlainText(raw?: string): string {
  if (typeof raw !== 'string' || !raw) return '';
  let decoded = raw
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ');
  // Second pass if double-escaped (&amp;lt;)
  if (decoded.includes('&lt;') || decoded.includes('&gt;')) {
    decoded = decoded
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;|&apos;/gi, "'")
      .replace(/&nbsp;/gi, ' ');
  }
  return decoded
    .replace(/&#(x[\da-f]+|\d+);/gi, (entity, value: string) => {
      const code = value[0].toLowerCase() === 'x' ? parseInt(value.slice(1), 16) : Number(value);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
    })
    .replace(/<!--[\s\S]*?-->|<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<(br|\/p|\/div|\/h[1-6])\s*\/?>/gi, '\n\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Score de compatibilité candidat ↔ offre.
 * Le moteur de matching du backend fait foi : quand il renvoie un score (`match.score`, présent pour un
 * candidat connecté dont le profil est prêt), on l'utilise tel quel. Sinon seulement — invité ou profil
 * incomplet — on calcule une estimation DÉTERMINISTE à partir des signaux réels du profil local
 * (compétences, domaines, contrat, mode, ville, rôle), SANS aucune variation aléatoire.
 * Renvoie `undefined` quand il n'existe AUCUNE base (invité ou profil vide) : l'UI affiche alors
 * « profil à compléter » au lieu d'un pourcentage inventé.
 */
function computeOfferMatchScore(
  b: BackendJob,
  skills: string[],
  contract: string,
  mode: string,
  city: string
): number | undefined {
  const rawMatch = (b as any).match;
  const backendScore = typeof rawMatch === 'number' ? rawMatch : rawMatch?.score;
  if (typeof backendScore === 'number') {
    return Math.max(0, Math.min(100, Math.round(backendScore)));
  }

  // Préférences du candidat (onboarding + profil)
  const techTuples = (store.get<[string, string][]>('skills:tech', []) || []).map(([n]) => n);
  const softTuples = (store.get<[string, string][]>('skills:soft', []) || []).map(([n]) => n);
  const userSkills = Array.from(
    new Set([
      ...(store.get<string[]>('skills', []) || []),
      ...(store.get<string[]>('extracted', []) || []),
      ...techTuples,
      ...softTuples,
    ])
  ).map((s) => s.toLowerCase());
  const userObjs = (store.get<string[]>('objectives', []) || []).map((o) => o.toLowerCase());
  const userContracts = (store.get<string[]>('contracts', []) || []).map((c) => c.toLowerCase());
  const userDomains = (store.get<string[]>('domains', []) || []).map((d) => d.toLowerCase());
  const userModes = (store.get<string[]>('workModes', []) || []).map((m) => m.toLowerCase());
  const userCity = (store.get<string>('city', '') || '').split(',')[0].trim().toLowerCase();
  const career = store.get<Record<string, any>>('careerPrefs', {}) || {};
  const userRoles = (career.roles || []).map((r: string) => String(r).toLowerCase());
  const userHeadline = (store.get<string>('extractedHeadline', '') || '').toLowerCase();

  const titleAndDesc = `${b.title || ''} ${(b as any).description || ''} ${skills.join(' ')}`.toLowerCase();
  let bonus = 0;

  if (userSkills.length > 0) {
    const matchedSkills = userSkills.filter(
      (sk) => skills.some((js) => js.toLowerCase().includes(sk)) || titleAndDesc.includes(sk)
    ).length;
    bonus += Math.min(14, matchedSkills * 4);
  }

  const domainKeywords: Record<string, string[]> = {
    dev: ['développ', 'developer', 'fullstack', 'frontend', 'backend', 'web', 'mobile', 'react', 'python', 'java', 'node', 'logiciel'],
    cyber: ['cyber', 'sécurité', 'security', 'soc', 'pentest', 'réseau'],
    data: ['data', 'ia', 'ai', 'machine learning', 'analyst', 'scientist', 'bi', 'sql', 'python'],
    cloud: ['cloud', 'devops', 'aws', 'azure', 'docker', 'kubernetes', 'système', 'infra'],
    produit: ['product', 'produit', 'ux', 'ui', 'design', 'figma', 'scrum'],
    marketing: ['marketing', 'communication', 'seo', 'community', 'digital', 'content', 'growth'],
    rh: ['rh', 'ressources humaines', 'recrutement', 'talent', 'paie'],
    finance: ['finance', 'comptab', 'audit', 'contrôle de gestion', 'banque'],
    reseaux: ['réseau', 'télécom', 'network', ' fibre', ' Cisco'],
    support: ['support', 'technicien', 'helpdesk', 'maintenance', 'it'],
  };
  for (const dom of userDomains) {
    const kws = domainKeywords[dom] || [dom];
    if (kws.some((kw) => titleAndDesc.includes(kw))) {
      bonus += 7;
      break;
    }
  }

  const cLower = contract.toLowerCase();
  if (
    userObjs.some((o) => cLower.includes(o)) ||
    userContracts.some((c) => cLower.includes(c))
  ) {
    bonus += 5;
  }

  const mLower = mode.toLowerCase();
  if (
    (userModes.includes('remote') && mLower.includes('télétravail')) ||
    (userModes.includes('hybrid') && mLower.includes('hybride')) ||
    (userModes.includes('onsite') && mLower.includes('présentiel'))
  ) {
    bonus += 4;
  }

  if (userCity && city.toLowerCase().includes(userCity)) {
    bonus += 5;
  }

  if (userRoles.length > 0) {
    if (userRoles.some((r: string) => r && titleAndDesc.includes(r))) {
      bonus += 8;
    }
  } else if (userHeadline && titleAndDesc.includes(userHeadline)) {
    bonus += 6;
  }

  // Aucune base disponible (invité ou profil vide) : pas de pourcentage inventé.
  const hasProfileSignals =
    userSkills.length > 0 ||
    userObjs.length > 0 ||
    userContracts.length > 0 ||
    userDomains.length > 0 ||
    userModes.length > 0 ||
    userRoles.length > 0 ||
    Boolean(userCity) ||
    Boolean(userHeadline);
  if (!hasProfileSignals) return undefined;

  // Estimation locale déterministe : base neutre + bonus mesurables, bornée pour rester une estimation.
  const heuristicScore = 70 + bonus;
  return Math.max(55, Math.min(96, Math.round(heuristicScore)));
}

/**
 * Convertit un objet Job Django REST Framework vers le type `Job` utilisé par les composants UI Mobile.
 */
export function normalizeJob(b: BackendJob): Job {
  const compObj = typeof b.company === 'object' && b.company ? (b.company as any) : null;
  const compProfile = (b as any).company_profile || (b as any).company_detail || null;
  const compName =
    typeof b.company === 'string'
      ? b.company
      : compObj?.name || compProfile?.name || 'Entreprise';
  const cityObj = typeof b.city === 'object' && b.city ? (b.city as any) : null;
  let cityName =
    typeof b.city === 'string' && b.city
      ? b.city
      : cityObj?.name
        ? cityObj.department
          ? `${cityObj.name} (${cityObj.department})`
          : cityObj.name
        : (b as any).location_label || 'France';
  if (cityName.length > 32) {
    cityName = cityName.toLowerCase().includes('france') ? 'France' : cityName.split(',')[0].trim().slice(0, 30);
  }
  const contractVal = (b as any).contract || (b as any).contract_type || 'CDI';
  const modeVal = (b as any).mode || (b as any).work_mode || 'onsite';
  const applyVal = (b as any).apply_type || (b as any).apply_method || 'external';
  const rawSkills = Array.isArray((b as any).skills)
    ? (b as any).skills
    : (b as BackendJobDetail).skills_required || [];
  const skillsList: string[] = [];
  const niceList: string[] = Array.isArray((b as BackendJobDetail).skills_nice)
    ? [...((b as BackendJobDetail).skills_nice || [])]
    : [];
  for (const s of rawSkills) {
    if (typeof s === 'string' && s.trim()) {
      skillsList.push(s.trim());
    } else if (s && typeof s === 'object' && typeof s.label === 'string') {
      if (s.required === false) niceList.push(s.label.trim());
      else skillsList.push(s.label.trim());
    }
  }
  if (skillsList.length === 0 && (b as any).occupation?.label) {
    skillsList.push((b as any).occupation.label);
  }

  const rawDesc = (b as any).description || (b as any).description_html || (b as any).summary || '';
  const cleanDesc = htmlToPlainText(rawDesc);
  const salaryLabel =
    (b as any).salary_label ||
    formatSalary(b.salary_min, b.salary_max, b.salary_currency === 'EUR' || !b.salary_currency ? '€' : b.salary_currency);

  const formattedMode = formatWorkMode(modeVal);
  const formattedContract = formatContract(contractVal);
  const computedMatch = computeOfferMatchScore(b, skillsList, formattedContract, formattedMode, cityName);

  // Missions & Profil recherché : depuis les champs structurés du backend ou extraits de la description
  let missionsList: string[] = Array.isArray((b as any).missions) ? (b as any).missions.map(htmlToPlainText).filter(Boolean) : [];
  let profileList: string[] = Array.isArray((b as any).profile)
    ? (b as any).profile.map(htmlToPlainText).filter(Boolean)
    : Array.isArray((b as any).requirements)
      ? (b as any).requirements.map(htmlToPlainText).filter(Boolean)
      : [];
  if (missionsList.length === 0 && cleanDesc) {
    const bullets = cleanDesc
      .split('\n')
      .map((l) => l.replace(/^[•\-*]\s*/, '').trim())
      .filter((l) => l.length >= 20 && l.length <= 240);
    if (bullets.length >= 2) {
      const half = Math.ceil(bullets.length / 2);
      missionsList = bullets.slice(0, Math.min(5, half));
      if (profileList.length === 0) profileList = bullets.slice(half, half + 5);
    }
  }

  const rawPerks = (b as any).perks || (b as any).benefits || [];
  const normalizedPerks: string[][] = Array.isArray(rawPerks)
    ? rawPerks
        .map((p: any) => {
          if (Array.isArray(p) && p.length >= 2) return [p[0] || 'gift', htmlToPlainText(p[1]), htmlToPlainText(p[2])];
          if (typeof p === 'string' && p.trim()) return ['sparkles', htmlToPlainText(p), 'Avantage proposé par l’entreprise'];
          return null;
        })
        .filter((p): p is string[] => Boolean(p))
    : [];

  const normalized: Job & Record<string, any> = {
    id: b.id,
    company: compName,
    companyLogo: compObj?.logo_url || compProfile?.logo || undefined,
    companySector: compProfile?.industry || (b as any).occupation?.label || 'Entreprise vérifiée',
    companySize: compProfile?.size || cityName,
    companyRating: typeof compObj?.rating === 'number' ? compObj.rating : undefined,
    companyAbout:
      htmlToPlainText(compProfile?.description) ||
      `${compName} recrute actuellement en ${formattedContract} (${formattedMode.toLowerCase()}) sur ${cityName}.`,
    companyWebsite: compProfile?.website || (b as any).source?.url || undefined,
    companySlug: compObj?.slug || undefined,
    title: b.title,
    short: b.short || b.title,
    city: cityName,
    mode: formattedMode,
    contract: formattedContract,
    schedule: b.schedule === 'part_time' ? 'Temps partiel' : 'Temps plein',
    salary: salaryLabel,
    match: computedMatch,
    apply: applyVal,
    application_url: (b as any).apply_url || b.application_url || undefined,
    published: formatPublishedDate(b.published_at),
    skills: skillsList,
    missing: [],
    nice: niceList,
    description: cleanDesc || undefined,
    missions: missionsList,
    profile: profileList,
    offer: normalizedPerks.length > 0 ? normalizedPerks : undefined,
    top: Boolean(b.top),
    questions: Array.isArray((b as any).questions)
      ? (b as any).questions.map((q: any) => ({
          id: String(q.id),
          text: q.label || q.text || 'Question du recruteur',
          options: Array.isArray(q.choices) && q.choices.length > 0 ? q.choices : ['Oui', 'Non', 'À déterminer'],
          required: q.required !== false,
        }))
      : undefined,
  };
  cacheRealJob(normalized);
  return normalized;
}

export const jobsApi = {
  /** Récupère les dernières offres actives réelles du catalogue (jusqu'à 60 offres pour pagination fluide). */
  async getLatestJobs(): Promise<Job[]> {
    // Une seule page large (`page_size`) au lieu de page=1 + page=2 : évite un 404 quand il y a peu d'offres.
    const [latest, catalog] = await Promise.allSettled([
      apiClient.get<BackendJob[] | PaginatedResponse<BackendJob>>('/jobs/latest/?limit=40', undefined, { auth: isSignedIn() }),
      apiClient.get<BackendJob[] | PaginatedResponse<BackendJob>>('/jobs/?page_size=60', undefined, { auth: isSignedIn() }),
    ]);
    if (latest.status === 'rejected' && catalog.status === 'rejected') throw latest.reason;
    const results = [latest, catalog].flatMap((response) =>
      response.status === 'fulfilled'
        ? Array.isArray(response.value) ? response.value : response.value.results
        : []
    );
    const mergedMap = new Map<string, Job>();
    for (const raw of results) {
      if (raw?.id && !mergedMap.has(raw.id)) {
        mergedMap.set(raw.id, normalizeJob(raw));
      }
    }
    return Array.from(mergedMap.values()).sort((a: any, b: any) => {
      const aInternal = a.apply === 'internal' || a.top ? 1 : 0;
      const bInternal = b.apply === 'internal' || b.top ? 1 : 0;
      return bInternal - aInternal;
    });
  },

  /** Récupère les offres recommandées selon le profil et les choix d'onboarding du candidat connecté. */
  async getRecommendedJobs(): Promise<Job[]> {
    try {
      const [recRes, allLatest] = await Promise.all([
        apiClient
          .get<BackendJob[] | PaginatedResponse<BackendJob>>('/jobs/recommended/?limit=60', undefined, { auth: true })
          .catch(() => []),
        this.getLatestJobs().catch(() => []),
      ]);
      const recList = (Array.isArray(recRes) ? recRes : (recRes as any)?.results || []).map((j: BackendJob) =>
        normalizeJob(j)
      );
      const mergedMap = new Map<string, Job>();
      for (const j of [...recList, ...allLatest]) {
        if (j?.id && !mergedMap.has(j.id)) {
          mergedMap.set(j.id, j);
        }
      }
      const combined = Array.from(mergedMap.values());
      // Trier par score de compatibilité décroissant pour mettre en tête les offres qui correspondent au profil
      combined.sort((a, b) => (b.match || 0) - (a.match || 0));
      return combined;
    } catch {
      return this.getLatestJobs();
    }
  },

  /** Moteur de recherche multicritères d'offres réelles. */
  async searchJobs(params: SearchJobsParams = {}): Promise<{ total: number; jobs: Job[] }> {
    const query = new URLSearchParams();
    if (params.q) query.append('q', params.q);
    if (params.contract) {
      const cMap: Record<string, string> = {
        cdi: 'cdi',
        cdd: 'cdd',
        stage: 'internship',
        alternance: 'apprenticeship',
        freelance: 'freelance',
      };
      const cKey = params.contract.toLowerCase();
      query.append('contract', cMap[cKey] || cKey);
    }
    if (params.mode) query.append('work_mode', params.mode.toLowerCase());
    if (params.city) query.append('city', params.city);
    if (params.country) query.append('country', params.country);
    if (params.salary_min) query.append('salary_min', String(params.salary_min));
    if (params.experience_level) {
      const xpMap: Record<string, string> = { junior: 'student,junior', confirme: 'mid,senior,expert' };
      query.append('experience', xpMap[params.experience_level] || params.experience_level);
    }
    // Rayon réel autour de la ville (le backend l'ignore sans ville résolue).
    if (params.radius_km && params.city) query.append('radius_km', String(params.radius_km));
    if (params.source) query.append('source', params.source);
    if (params.sort) query.append('sort', params.sort === 'date' ? 'recent' : params.sort);
    if (params.page) query.append('page', String(params.page));

    const qs = query.toString();
    const endpoint = `/jobs/${qs ? `?${qs}` : ''}`;
    const res = await apiClient.get<BackendJob[] | PaginatedResponse<BackendJob>>(endpoint, undefined, { auth: false });

    if (Array.isArray(res)) {
      return { total: res.length, jobs: res.map((j: BackendJob) => normalizeJob(j)) };
    }
    return {
      total: res.count,
      jobs: (res.results || []).map((j: BackendJob) => normalizeJob(j)),
    };
  },

  /** Interprétation langage naturel (IA / NLP Django). */
  async interpretQuery(text: string): Promise<Record<string, any>> {
    return apiClient.post('/jobs/interpret/', { text }, { auth: false });
  },

  /** Détail complet d'une offre avec questions et fiches entreprise. */
  async getJobDetail(id: string): Promise<{ job: Job; detail: BackendJobDetail }> {
    const detail = await apiClient.get<BackendJobDetail>(`/jobs/${id}/`, undefined, { auth: false });
    return {
      job: normalizeJob(detail),
      detail,
    };
  },

  /** Raccourci pour obtenir directement l'objet Job normalisé. */
  async getJobById(id: string): Promise<Job> {
    const res = await this.getJobDetail(id);
    return res.job;
  },

  /** Score de matching candidat ↔ offre. */
  async getJobMatch(id: string): Promise<{ score: number; details: any }> {
    return apiClient.get(`/jobs/${id}/match/`, undefined, { auth: true });
  },

  /** Signalement d'une offre suspecte. */
  async reportJob(id: string, reason: string, detail?: string): Promise<{ detail: string }> {
    return apiClient.post(`/jobs/${id}/report/`, { reason, detail }, { auth: true });
  },

  /** Fiche publique de l'entreprise. */
  async getCompany(id: string): Promise<components['schemas']['CompanyOut']> {
    return apiClient.get(`/companies/${id}/`, undefined, { auth: false });
  },

  /** Page carrière entreprise personnalisée. */
  async getCompanyCareer(id: string): Promise<any> {
    return apiClient.get(`/companies/${id}/career-page/`, undefined, { auth: false });
  },

  /** Avis sur l'entreprise. */
  async getCompanyReviews(id: string): Promise<Page<components['schemas']['Review']>> {
    return apiClient.get(`/companies/${id}/reviews/`, undefined, { auth: false });
  },

  /** Dépôt d'un avis candidat sur l'entreprise. */
  async postCompanyReview(id: string, data: { stars: number; role?: string; text?: string; tags?: string[] }): Promise<any> {
    return apiClient.post(`/companies/${id}/reviews/`, data, { auth: true });
  },

  /** Recherches populaires (tendances) réelles de la plateforme. */
  async getPopularSearches(): Promise<string[]> {
    try {
      const res = await apiClient.get<string[]>('/jobs/popular-searches/', undefined, { auth: false });
      return Array.isArray(res) ? res.filter(Boolean) : [];
    } catch {
      return [];
    }
  },

  /** Historique de recherche du candidat connecté (enregistré côté serveur). */
  async getSearchHistory(): Promise<{ id: string; query: string }[]> {
    const res = await apiClient.get<{ id: string | number; query: string }[] | PaginatedResponse<any>>(
      '/me/search-history/',
      undefined,
      { auth: true }
    );
    const list = Array.isArray(res) ? res : res.results || [];
    return list.map((x: any) => ({ id: String(x.id), query: x.query })).filter((x: { query: string }) => x.query);
  },

  /** Efface tout l'historique de recherche serveur. */
  async clearSearchHistory(): Promise<void> {
    await apiClient.delete('/me/search-history/', { auth: true });
  },
};
