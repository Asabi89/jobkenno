import type { Job } from '@/shared/types';

/**
 * Cache en mémoire des offres RÉELLES déjà chargées depuis l'API (renseigné par `normalizeJob`).
 * Sert à afficher une carte/détail sans re-fetch immédiat. Aucune donnée de démonstration : si une offre
 * n'est pas en cache, l'appelant la récupère via `jobsApi.getJobDetail(id)`.
 */
const dynamicJobCache: Record<string, Job> = {};

export function cacheRealJob(job: Job) {
  if (job && job.id) {
    dynamicJobCache[job.id] = job;
  }
}

export function getCachedJob(id: string): Job | undefined {
  return dynamicJobCache[id];
}
