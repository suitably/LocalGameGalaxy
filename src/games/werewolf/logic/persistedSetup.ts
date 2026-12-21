import type { Player, Role, RoleDefinition } from './types';

export interface WerewolfSetupSettings {
  enabledRoles?: Role[];
  numWerewolves?: number;
}

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Per-field validation: any object passes; a field of the wrong type is dropped from the
 * freshly parsed object so the reader's `??` default applies to that field only.
 */
export function isWerewolfSetupSettings(v: unknown): v is WerewolfSetupSettings {
  if (!isObject(v)) return false;
  if (!Array.isArray(v.enabledRoles)) delete v.enabledRoles;
  if (typeof v.numWerewolves !== 'number') delete v.numWerewolves;
  return true;
}

/** Setup players need an id and a name; other fields are filled by the reducer. */
export const isSetupPlayer = (v: unknown): v is Player =>
  isObject(v) && typeof v.id === 'string' && typeof v.name === 'string';

export const isCustomRole = (v: unknown): v is RoleDefinition =>
  isObject(v) &&
  typeof v.id === 'string' &&
  typeof v.name === 'string' &&
  (v.abilities === undefined || Array.isArray(v.abilities));

export const isArray = (v: unknown): v is unknown[] => Array.isArray(v);
