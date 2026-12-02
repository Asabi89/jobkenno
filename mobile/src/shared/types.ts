/**
 * Shared candidate-facing domain types (decoupled from any mock/demo data).
 */

export type Review = {
  id: string;
  initials: string;
  tint: string;
  name: string;
  role: string;
  date: string;
  stars: number;
  text: string;
  tags: string[];
};

export type Company = {
  id: string;
  name: string;
  logo?: any;
  sector: string;
  size: string;
  rating: number | null;
  founded?: string;
  hq?: string;
  website?: string;
  about?: string;
  values?: string[];
  perks?: string[][];
  photos?: number[];
  /** Real company photos (signed URLs returned by /api/v1/companies/<slug>/). */
  photoUrls?: { url: string; caption?: string }[];
  reviews?: {
    average: number;
    total: number;
    distribution: number[];
    items: Review[];
  };
};

export type Job = {
  id: string;
  company: string;
  title: string;
  short?: string;
  city: string;
  mode: string;
  contract: string;
  schedule: string;
  salary: string | null;
  match?: number;
  apply: string;
  published: string;
  skills: string[];
  missing: string[];
  nice: string[];
  description?: string;
  missions?: string[];
  profile?: string[];
  offer?: string[][];
  why?: string[];
  details?: [string, number, number][];
};
