/**
 * Référentiels publics servis par le backend (`/catalog/*`) : objectifs, domaines, vocabulaires, métiers.
 * Source de vérité unique de l'onboarding, du profil et des filtres — l'app n'a plus de listes en dur.
 */
import { apiClient } from '@/shared/api';

export interface CatalogObjective {
  code: string;
  label: string;
  description: string;
  contract_types: string[];
}

export interface CatalogDomain {
  code: string;
  label: string;
  icon: string;
  occupations_count: number;
}

export interface CatalogOccupation {
  id: string;
  code: string;
  label: string;
  domain: string | null;
  domain_code: string | null;
  subdomain?: string | null;
  matched_label?: string;
}

export interface CatalogSkill {
  id: string;
  name: string;
  kind: string; // tech | tool | soft | language | business
  category?: string;
  popular?: boolean;
  logo_url?: string | null;
}

export interface Vocab {
  value: string;
  label: string;
}

export interface Vocabularies {
  contract_types: Vocab[];
  work_modes: Vocab[];
  experience_levels: Vocab[];
  education_levels: Vocab[];
  skill_levels: Vocab[];
  language_levels: Vocab[];
  skill_kinds: Vocab[];
}

export const catalogApi = {
  /** Objectifs professionnels proposés à l'onboarding (ordonnés, avec les contrats qu'ils impliquent). */
  async getObjectives(): Promise<CatalogObjective[]> {
    const res = await apiClient.get<CatalogObjective[]>('/catalog/objectives/', undefined, { auth: false });
    return Array.isArray(res) ? res : [];
  },

  /** Domaines métiers (ROME) avec le nombre réel de métiers rattachés. */
  async getDomains(): Promise<CatalogDomain[]> {
    const res = await apiClient.get<CatalogDomain[]>('/catalog/domains/', undefined, { auth: false });
    return Array.isArray(res) ? res : [];
  },

  /** Valeurs autorisées (contrats, modes, niveaux d'expérience / étude, niveaux de compétence et de langue). */
  async getVocabularies(): Promise<Vocabularies | null> {
    try {
      return await apiClient.get<Vocabularies>('/catalog/vocabularies/', undefined, { auth: false });
    } catch {
      return null;
    }
  },

  /** Recherche de métiers (ROME) par texte, éventuellement restreinte à un domaine. */
  async searchOccupations(q = '', domain?: string, limit = 20): Promise<CatalogOccupation[]> {
    const params: Record<string, string> = { limit: String(limit) };
    if (q) params.q = q;
    if (domain) params.domain = domain;
    const res = await apiClient.get<CatalogOccupation[]>('/catalog/occupations/', params, { auth: false });
    return Array.isArray(res) ? res : [];
  },

  /** Compétences (savoirs, logiciels, savoir-être, langues) : recherche texte et/ou filtrage par type.
   * Sans `q`, renvoie les compétences populaires (du type demandé). */
  async searchSkills(q = '', kind?: string, limit = 24): Promise<CatalogSkill[]> {
    const params: Record<string, string> = { limit: String(limit) };
    if (q) params.q = q;
    if (kind) params.kind = kind;
    const res = await apiClient.get<CatalogSkill[]>('/catalog/skills/', params, { auth: false });
    return Array.isArray(res) ? res : [];
  },
};
