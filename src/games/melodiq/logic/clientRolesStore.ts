import { normalizeRole, readRoles, writeRoles } from './clientRoles';
import type { ClientRole } from '../types';

type Listener = () => void;

/** Roles by device id; every value is normalised, so `singer` / unknown values read as `guest`. */
export interface ClientRolesStore {
  getRole(deviceIdOrPeerId: string): ClientRole;
  getAll(): Record<string, ClientRole>;
  setRole(id: string, role: unknown): void;
  /** Drops what is stored for `id`; it is a guest again. */
  forget(id: string): void;
  /** Replaces all roles. */
  replace(roles: Record<string, unknown>): void;
  subscribe(listener: Listener): () => void;
}

const normalizeAll = (roles: Record<string, unknown>): Record<string, ClientRole> =>
  Object.fromEntries(Object.entries(roles).map(([id, role]) => [id, normalizeRole(role)]));

const sameRoles = (a: Record<string, ClientRole>, b: Record<string, ClientRole>): boolean => {
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => a[k] === b[k]);
};

/** `load` runs once, on first access; `save` and the listeners run only when the roles change. */
export function createClientRolesStore(
  load: () => Record<string, unknown> = () => ({}),
  save: (roles: Record<string, ClientRole>) => void = () => {},
): ClientRolesStore {
  let roles: Record<string, ClientRole> | null = null;
  const listeners = new Set<Listener>();
  const current = (): Record<string, ClientRole> => (roles ??= normalizeAll(load()));

  const commit = (next: Record<string, ClientRole>) => {
    if (sameRoles(current(), next)) return;
    roles = next;
    save(next);
    [...listeners].forEach((listener) => listener());
  };

  return {
    getRole: (id) => current()[id] ?? normalizeRole(undefined),
    getAll: () => ({ ...current() }),
    setRole: (id, role) => commit({ ...current(), [id]: normalizeRole(role) }),
    forget: (id) =>
      commit(Object.fromEntries(Object.entries(current()).filter(([other]) => other !== id))),
    replace: (next) => commit(normalizeAll(next)),
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** The host's roles, seeded from storage; implements the roster role source of the WebRTC host. */
export const clientRolesStore = createClientRolesStore(readRoles, writeRoles);
