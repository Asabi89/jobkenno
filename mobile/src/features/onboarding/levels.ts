/**
 * Niveaux d'expérience : énumération du backend (`catalog` → vocabulaire `experience_levels`,
 * valeurs student/junior/mid/senior/expert). Les libellés reprennent ceux du backend ; la présentation
 * (icône, teinte) est locale, comme pour les domaines et les compétences. `canonicalLevel` ramène les
 * anciennes valeurs stockées (fr) vers les codes backend pour ne rien casser des profils déjà saisis.
 */
import type { IconName } from '@/shared/ui';

export interface ExperienceLevel {
  value: string;
  label: string; // libellé complet (identique au vocabulaire backend)
  short: string; // libellé court pour les tuiles
  icon: IconName;
  color: string;
  tint: string;
}

export const EXPERIENCE_LEVELS: ExperienceLevel[] = [
  { value: 'student', label: 'Étudiant / sans expérience', short: 'Étudiant', icon: 'graduation-cap', color: '#E8A800', tint: '#FFF7DE' },
  { value: 'junior', label: 'Débutant (0–2 ans)', short: 'Débutant', icon: 'sprout', color: '#16A34A', tint: '#EEF9F3' },
  { value: 'mid', label: 'Confirmé (3–5 ans)', short: 'Confirmé', icon: 'chart-column', color: '#2F6FE4', tint: '#EEF3FE' },
  { value: 'senior', label: 'Senior (6–10 ans)', short: 'Senior', icon: 'briefcase-business', color: '#0D9488', tint: '#E0F2F1' },
  { value: 'expert', label: 'Expert (10 ans et plus)', short: 'Expert', icon: 'sparkles', color: '#7C4DDB', tint: '#F4EFFD' },
];

// Anciennes valeurs (mock fr) → code backend.
const LEGACY: Record<string, string> = {
  debutant: 'junior',
  intermediaire: 'mid',
  confirme: 'senior',
  // 'expert' est déjà un code valide.
};

/** Ramène une valeur stockée (ancienne ou nouvelle) vers un code backend connu, ou '' si inconnue. */
export function canonicalLevel(stored: string): string {
  if (!stored) return '';
  const v = LEGACY[stored] || stored;
  return EXPERIENCE_LEVELS.some((l) => l.value === v) ? v : '';
}
