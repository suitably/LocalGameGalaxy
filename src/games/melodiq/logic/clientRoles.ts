import { storage, STORAGE_KEYS } from '../../../lib/storage';
import type { ClientRole } from '../types';

export const DEFAULT_CLIENT_ROLE: ClientRole = 'singer';

export const readRoles = (): Record<string, ClientRole> =>
  storage.getJson<Record<string, ClientRole>>(STORAGE_KEYS.MELODIQ_CLIENT_ROLES, {});

/** Stored role of a device; devices without one (or without an id) are singers. */
export const getRoleForDevice = (deviceId?: string): ClientRole =>
  (deviceId && readRoles()[deviceId]) || DEFAULT_CLIENT_ROLE;
