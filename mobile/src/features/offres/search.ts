/**
 * Search logic of the prototype (frontend/js/pages/p24-rechercher.js), copied as-is:
 * text search over demo offers, quick filters, recent searches, and the rule-based « natural language » mode
 * (mirrors backend/apps/candidates/services/search.py · interpret_query).
 */
import { store } from '@/shared/storage';
import type { IconName } from '@/shared/ui';

export const CONTRACTS: [string, string, IconName][] = [
  ['', 'Tous', 'briefcase'],
  ['CDI', 'CDI', 'calendar'],
  ['Alternance', 'Alternance', 'graduation-cap'],
  ['Stage', 'Stage', 'file-text'],
  ['CDD', 'CDD', 'clock'],
];
export const MODES: [string, IconName][] = [
  ['Télétravail', 'house'],
  ['Hybride', 'users'],
  ['Présentiel', 'building'],
];
export const EXAMPLE = 'Trouve-moi une alternance en développement web à Paris pour 2025';
const DEFAULT_RECENT: string[] = [];

const NL = {
  contracts: [['cdi', 'CDI'], ['cdd', 'CDD'], ['alternance', 'Alternance'], ['apprentissage', 'Alternance'], ['stage', 'Stage'], ['freelance', 'Freelance']],
  modes: [['télétravail', 'Télétravail'], ['teletravail', 'Télétravail'], ['remote', 'Télétravail'], ['hybride', 'Hybride'], ['présentiel', 'Présentiel'], ['sur site', 'Présentiel']],
  stop: new Set(['trouve', 'moi', 'une', 'un', 'des', 'en', 'je', 'cherche', 'pour', 'poste', 'job', 'de', 'du', 'à', 'a', 'la', 'le', 'les', 'et', 'dans', 'sur', 'web']),
};

export type SearchState = { q: string; contract: string; modes: string[]; city: string; salaryMin?: string; xp?: string; radius?: string };

// Filtres avancés (prototype p24, 24/10/2026) : salaire minimum, niveau d'expérience, rayon.
export const SALARIES: [string, string][] = [
  ['', 'Indifférent'],
  ['35000', '≥ 35 k€'],
  ['40000', '≥ 40 k€'],
  ['45000', '≥ 45 k€'],
  ['50000', '≥ 50 k€'],
  ['60000', '≥ 60 k€'],
];
export const XP: [string, string][] = [
  ['', 'Tous niveaux'],
  ['junior', 'Débutant · alternance · stage'],
  ['confirme', 'Confirmé · senior'],
];
// Rayon réel : le backend filtre à la distance km (haversine) autour de la ville saisie, et garde
// les offres 100 % télétravail quel que soit l'éloignement (jobs/search.py · apply_filters).
export const RADIUS: [string, string][] = [
  ['', 'Partout en France'],
  ['remote', 'Télétravail uniquement'],
  ['10', 'Dans un rayon de 10 km'],
  ['25', 'Dans un rayon de 25 km'],
  ['50', 'Dans un rayon de 50 km'],
  ['100', 'Dans un rayon de 100 km'],
];
/** Free text → { q, contract, modes[], city } (rule-based, editable afterwards). */
export function interpret(text: string): SearchState {
  let rest = ` ${text.toLowerCase()} `;
  const out: SearchState = { q: '', contract: '', modes: [], city: '' };
  for (const [word, value] of NL.contracts)
    if (rest.includes(` ${word} `)) {
      out.contract = value;
      rest = rest.replace(` ${word} `, ' ');
    }
  for (const [word, value] of NL.modes)
    if (rest.includes(word)) {
      if (!out.modes.includes(value)) out.modes.push(value);
      rest = rest.replace(word, ' ');
    }
  const city = text.match(/\b(?:à|a|sur|vers)\s+([A-ZÉÈ][\wéèêç-]+)/);
  if (city) {
    out.city = city[1];
    rest = rest.replace(city[1].toLowerCase(), ' ');
  }
  out.q = rest
    .split(/[\s,.']+/)
    .filter((w) => w && !NL.stop.has(w) && !/^\d+$/.test(w))
    .join(' ');
  return out;
}

export const searchState = (): SearchState =>
  store.get('search', { q: store.get('searchQuery', ''), contract: '', modes: [], city: '', salaryMin: '', xp: '', radius: '' });

export const filterCount = (s: SearchState) =>
  (s.contract ? 1 : 0) + s.modes.length + (s.city ? 1 : 0) + (s.salaryMin ? 1 : 0) + (s.xp ? 1 : 0) + (s.radius ? 1 : 0);

export const recentSearches = () => store.get<string[]>('recentSearches', DEFAULT_RECENT);

export function remember(q: string) {
  if (!q) return;
  const recent = recentSearches().filter((r) => r !== q);
  store.set('recentSearches', [q, ...recent].slice(0, 6));
}

/** « Compris » summary of an interpreted sentence (null when nothing precise was understood). */
export function understoodParts(r: SearchState) {
  return [r.q && `mots-clés « ${r.q} »`, r.contract, ...r.modes, r.city && `à ${r.city}`].filter(Boolean) as string[];
}
