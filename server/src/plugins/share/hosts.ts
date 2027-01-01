import crypto from 'node:crypto';
import path from 'node:path';
// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { melodiqStateDir } from '../../plugins/melodiq/services/stateDir';
import { readStateFile, writeStateFile } from './stateFile';

export interface RememberedHost {
  /** The other server's id. */
  id: string;
  name: string;
  /** Origin it was last reached at. */
  url: string;
  grantId: string;
  /** Never sent to a client and never logged. */
  secret: string;
  scopes: string[];
  createdAt: number;
  lastUsedAt: number;
  /** Its songs appear in this server's library; missing means yes. */
  showSongs?: boolean;
}

export type HostInfo = Pick<
  RememberedHost,
  'id' | 'name' | 'url' | 'scopes' | 'createdAt' | 'lastUsedAt'
> & { showSongs: boolean };

interface HostFile {
  deviceId: string;
  hosts: RememberedHost[];
}

const isHost = (value: unknown): value is RememberedHost => {
  const h = value as Partial<RememberedHost> | null;
  return [h?.id, h?.name, h?.url, h?.grantId, h?.secret].every((v) => typeof v === 'string');
};

/**
 * The servers that remember this one (ADR-0015 decision 4, amendment), with the secrets they
 * gave it, in `share-hosts.json`.
 */
export class HostStore {
  constructor(
    private readonly dir: () => string = melodiqStateDir,
    private readonly now: () => number = Date.now,
  ) {}

  private file(): string {
    return path.join(this.dir(), 'share-hosts.json');
  }

  private read(): HostFile {
    const raw = readStateFile(this.file());
    return {
      deviceId: typeof raw.deviceId === 'string' ? raw.deviceId : crypto.randomUUID(),
      hosts: Array.isArray(raw.hosts) ? raw.hosts.filter(isHost) : [],
    };
  }

  /** This server's stable id as a puller; sent when it asks to be remembered. */
  deviceId(): string {
    const raw = readStateFile(this.file());
    if (typeof raw.deviceId === 'string') return raw.deviceId;
    const state = this.read();
    writeStateFile(this.file(), state);
    return state.deviceId;
  }

  get(id: string): RememberedHost | null {
    return this.read().hosts.find((h) => h.id === id) ?? null;
  }

  list(): HostInfo[] {
    return this.read().hosts.map(({ id, name, url, scopes, createdAt, lastUsedAt, showSongs }) => ({
      showSongs: showSongs !== false,
      id,
      name,
      url,
      scopes,
      createdAt,
      lastUsedAt,
    }));
  }

  /** Adds or replaces the entry of this host. */
  save(host: Omit<RememberedHost, 'createdAt' | 'lastUsedAt'>): void {
    const state = this.read();
    const now = this.now();
    // connecting again keeps the owner's choice about its songs
    const showSongs = state.hosts.find((h) => h.id === host.id)?.showSongs;
    state.hosts = [
      ...state.hosts.filter((h) => h.id !== host.id),
      { showSongs, ...host, createdAt: now, lastUsedAt: now },
    ];
    writeStateFile(this.file(), state);
  }

  /** Notes a successful connection, also at a new address. */
  used(id: string, url: string): void {
    const state = this.read();
    const host = state.hosts.find((h) => h.id === id);
    if (!host) return;
    host.url = url;
    host.lastUsedAt = this.now();
    writeStateFile(this.file(), state);
  }

  /** Whether this host's songs appear in the library; false when there is no such host. */
  setShowSongs(id: string, showSongs: boolean): boolean {
    const state = this.read();
    const host = state.hosts.find((h) => h.id === id);
    if (!host) return false;
    host.showSongs = showSongs;
    writeStateFile(this.file(), state);
    return true;
  }

  forget(id: string): boolean {
    const state = this.read();
    const kept = state.hosts.filter((h) => h.id !== id);
    if (kept.length === state.hosts.length) return false;
    writeStateFile(this.file(), { ...state, hosts: kept });
    return true;
  }
}

export const hostStore = new HostStore();
