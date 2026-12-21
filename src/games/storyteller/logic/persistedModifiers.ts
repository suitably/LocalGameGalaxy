import type { StoryModifierSettings } from '../types';

/**
 * The lobby merges each section over the defaults, so only a plain object is required; missing or
 * malformed sections fall back to the defaults when merged.
 */
export function isStoredModifiers(v: unknown): v is Partial<StoryModifierSettings> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
