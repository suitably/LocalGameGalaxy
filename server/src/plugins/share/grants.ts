import crypto from 'node:crypto';
import path from 'node:path';
// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { melodiqStateDir } from '../../plugins/melodiq/services/stateDir';
import { readStateFile, writeStateFile } from './stateFile';

/**
 * What a remembered device may do: `pull` (read the library) and `process` (ask this server to
 * separate vocals, off until the owner allows it). Scopes this version does not know are kept.
 */
type GrantScope = 'pull' | 'process' | (string & {});

interface Grant {
  id: string;
  /** Stable random id of the other server; a new grant for it replaces the old one. */
  deviceId: string;
  name: string;
  scopes: GrantScope[];
  createdAt: number;
  lastUsedAt: number | null;
}

/** A grant as the owner sees it. */
export type GrantInfo = Omit<Grant, 'deviceId'>;

export interface IssuedGrant {
  id: string;
  serverId: string;
  scopes: GrantScope[];
}

interface GrantFile {
  serverId: string;
  grants: Grant[];
}

const isGrant = (value: unknown): value is Grant => {
  const g = value as Partial<Grant> | null;
  return (
    typeof g?.id === 'string' &&
    typeof g.name === 'string' &&
    typeof g.createdAt === 'number' &&
    Array.isArray(g.scopes)
  );
};

const info = ({ id, name, scopes, createdAt, lastUsedAt }: Grant): GrantInfo => ({
  id,
  name,
  scopes,
  createdAt,
  lastUsedAt,
});

/**
 * The lasting grants this server gave to the owner's other devices (ADR-0015 decision 4,
 * amendment), in `share-grants.json`: what each may do. Who the device is, only the fingerprint
 * of its key says (`core/hostLink/trustStore.ts`). No expiry; the owner revokes them one by one.
 */
export class GrantStore {
  constructor(
    private readonly dir: () => string = melodiqStateDir,
    private readonly now: () => number = Date.now,
  ) {}

  private file(): string {
    return path.join(this.dir(), 'share-grants.json');
  }

  private read(): GrantFile {
    const raw = readStateFile(this.file());
    const grants = Array.isArray(raw.grants) ? raw.grants.filter(isGrant) : [];
    const state = {
      serverId: typeof raw.serverId === 'string' ? raw.serverId : crypto.randomUUID(),
      grants,
    };
    // an older version stored the hash of a bearer secret: it goes at once
    if (grants.some((g) => 'secretHash' in g)) {
      for (const grant of grants) delete (grant as { secretHash?: string }).secretHash;
      writeStateFile(this.file(), state);
    }
    return state;
  }

  /** This server's stable id, so that a device can tell it from another one at the same address. */
  serverId(): string {
    const raw = readStateFile(this.file());
    // written once: the route that tells it is open to every device on the LAN
    if (typeof raw.serverId === 'string') return raw.serverId;
    const state = this.read();
    writeStateFile(this.file(), state);
    return state.serverId;
  }

  /** The newest grant of the server `deviceId`, if it is remembered. */
  idOf(deviceId: string): string | null {
    return (
      this.read()
        .grants.filter((g) => g.deviceId === deviceId)
        .pop()?.id ?? null
    );
  }

  /** The other grants of the same device as `id`. */
  siblings(id: string): string[] {
    const { grants } = this.read();
    const own = grants.find((g) => g.id === id);
    return own
      ? grants.filter((g) => g.id !== id && g.deviceId === own.deviceId).map((g) => g.id)
      : [];
  }

  /** One grant as the owner sees it. */
  get(id: string): GrantInfo | null {
    const grant = this.read().grants.find((g) => g.id === id);
    return grant ? info(grant) : null;
  }

  /**
   * A new grant for `deviceId`, with `pull` only. One it already has stays until the new pairing is
   * confirmed (`pairing.ts`): who sends an id at pairing has not proved to be that device.
   */
  issue(name: string, deviceId: string): IssuedGrant {
    const state = this.read();
    const grant: Grant = {
      id: crypto.randomUUID(),
      deviceId,
      name,
      scopes: ['pull'],
      createdAt: this.now(),
      lastUsedAt: null,
    };
    state.grants = [...state.grants, grant];
    writeStateFile(this.file(), state);
    return { id: grant.id, serverId: state.serverId, scopes: grant.scopes };
  }

  /** True while the grant exists and carries `scope`. */
  has(id: string, scope: GrantScope): boolean {
    return this.read().grants.some((g) => g.id === id && g.scopes.includes(scope));
  }

  /** Adds or removes `scope`; false when there is no such grant. */
  setScope(id: string, scope: GrantScope, allowed: boolean): boolean {
    const state = this.read();
    const grant = state.grants.find((g) => g.id === id);
    if (!grant) return false;
    const others = grant.scopes.filter((s) => s !== scope);
    grant.scopes = allowed ? [...others, scope] : others;
    writeStateFile(this.file(), state);
    return true;
  }

  list(): GrantInfo[] {
    return this.read().grants.map(info);
  }

  revoke(id: string): boolean {
    const state = this.read();
    const kept = state.grants.filter((g) => g.id !== id);
    if (kept.length === state.grants.length) return false;
    writeStateFile(this.file(), { ...state, grants: kept });
    return true;
  }
}

export const grantStore = new GrantStore();
