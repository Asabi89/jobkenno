/**
 * Raccourcis vers les types générés depuis le schéma du serveur (`schema.ts`, ne pas modifier à la main :
 * `npm run api:types`). Exemple : `Schema<'JobListSerializer'>`.
 */
import type { components } from './schema';

export type Schemas = components['schemas'];
export type Schema<K extends keyof Schemas> = Schemas[K];
