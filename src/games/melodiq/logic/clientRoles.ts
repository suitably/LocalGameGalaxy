import { storage, STORAGE_KEYS } from '../../../lib/storage';
import type { ClientRole } from '../types';

export const DEFAULT_CLIENT_ROLE: ClientRole = 'guest';

const CLIENT_ROLES: readonly string[] = ['admin', 'queue_manager', 'queue_contributor', 'guest'];

/**
 * A role from storage or the wire as a `ClientRole`. The former role `singer` (and anything
 * unknown, e.g. the old phone placeholder `spectator`) reads as the default, `guest`.
 */
export const normalizeRole = (value: unknown): ClientRole =>
  typeof value === 'string' && CLIENT_ROLES.includes(value)
    ? (value as ClientRole)
    : DEFAULT_CLIENT_ROLE;

/** Stored roles by device id, every value normalised (`singer` reads as `guest`). */
export const readRoles = (): Record<string, ClientRole> => {
  const stored = storage.getJson<Record<string, unknown>>(STORAGE_KEYS.MELODIQ_CLIENT_ROLES, {});
  return Object.fromEntries(Object.entries(stored).map(([id, role]) => [id, normalizeRole(role)]));
};

export const writeRoles = (roles: Record<string, ClientRole>): void => {
  storage.setJson(STORAGE_KEYS.MELODIQ_CLIENT_ROLES, roles);
};

/** Stored role of a device; devices without one (or without an id) are guests. */
export const getRoleForDevice = (deviceId?: string): ClientRole =>
  (deviceId && readRoles()[deviceId]) || DEFAULT_CLIENT_ROLE;
