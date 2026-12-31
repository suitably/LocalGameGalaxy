import crypto from 'node:crypto';
import path from 'node:path';
import { safeEqual } from '../../core/auth';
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
  secretHash: string;
  createdAt: number;
  lastUsedAt: number | null;
}

/** A grant as the owner sees it: nothing that opens anything. */
export type GrantInfo = Omit<Grant, 'secretHash' | 'deviceId'>;

export interface IssuedGrant {
  id: string;
  /** Told once, to the other server; here only its hash is stored. */
  secret: string;
  serverId: string;
  scopes: GrantScope[];
}

interface GrantFile {
  serverId: string;
  grants: Grant[];
}

const hashSecret = (secret: string): string =>
  crypto.createHash('sha256').update(secret).digest('hex');

const isGrant = (value: unknown): value is Grant => {
  const g = value as Partial<Grant> | null;
  return (
    typeof g?.id === 'string' &&
    typeof g.secretHash === 'string' &&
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
 * amendment), in `share-grants.json`. No expiry; the owner revokes them one by one.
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
    return {
      serverId: typeof raw.serverId === 'string' ? raw.serverId : crypto.randomUUID(),
      grants: Array.isArray(raw.grants) ? raw.grants.filter(isGrant) : [],
    };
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

  /** The grant the server `deviceId` holds, if it is remembered. */
  idOf(deviceId: string): string | null {
    return this.read().grants.find((g) => g.deviceId === deviceId)?.id ?? null;
  }

  /** One grant as the owner sees it. */
  get(id: string): GrantInfo | null {
    const grant = this.read().grants.find((g) => g.id === id);
    return grant ? info(grant) : null;
  }

  issue(name: string, deviceId: string): IssuedGrant {
    const state = this.read();
    const secret = crypto.randomBytes(32).toString('hex');
    const grant: Grant = {
      id: crypto.randomUUID(),
      deviceId,
      name,
      scopes: ['pull'],
      secretHash: hashSecret(secret),
      createdAt: this.now(),
      lastUsedAt: null,
    };
    state.grants = [...state.grants.filter((g) => g.deviceId !== deviceId), grant];
    writeStateFile(this.file(), state);
    return { id: grant.id, secret, serverId: state.serverId, scopes: grant.scopes };
  }

  /** The grant of `id` when `secret` is its secret; notes the use. */
  use(id: string, secret: string): GrantInfo | null {
    const state = this.read();
    const grant = state.grants.find((g) => g.id === id);
    if (!grant || !safeEqual(hashSecret(secret), grant.secretHash)) return null;
    grant.lastUsedAt = this.now();
    writeStateFile(this.file(), state);
    return info(grant);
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
