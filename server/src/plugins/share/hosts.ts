import crypto from 'node:crypto';
import path from 'node:path';
import { DEFAULT_HOST_LINK_PORT } from '../../core/hostLink/settings';
import { hostOf, linkAddress } from '../../core/hostLink/address';
// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { melodiqStateDir } from '../../plugins/melodiq/services/stateDir';
import { readStateFile, writeStateFile } from './stateFile';

export interface RememberedHost {
  /** The other server's id. */
  id: string;
  name: string;
  /** Its TLS port, for an address typed without one. */
  linkPort: number;
  /** `host:port` of its TLS port, the last working one first. */
  addresses: string[];
  scopes: string[];
  createdAt: number;
  lastUsedAt: number;
  /** Its songs appear in this server's library; missing means yes. */
  showSongs?: boolean;
}

export type HostInfo = Pick<
  RememberedHost,
  'id' | 'name' | 'addresses' | 'scopes' | 'createdAt' | 'lastUsedAt'
> & {
  /** The address it is tried at first. */
  url: string;
  showSongs: boolean;
  /** No address answered the last time it was tried. */
  away: boolean;
};

interface HostFile {
  deviceId: string;
  hosts: RememberedHost[];
}

/** Addresses kept per device: the one of the pairing, later working and typed ones. */
const MAX_ADDRESSES = 6;

type Stored = Partial<RememberedHost> & { url?: unknown; secret?: unknown; grantId?: unknown };

/**
 * An entry of the file, or null. One written by an older version has a URL of the plain port and
 * a bearer secret: the host is kept, the secret and the URL are not.
 */
function parseHost(value: unknown): RememberedHost | null {
  const h = value as Stored | null;
  if (typeof h?.id !== 'string' || typeof h.name !== 'string') return null;
  const linkPort = typeof h.linkPort === 'number' ? h.linkPort : DEFAULT_HOST_LINK_PORT;
  const old = typeof h.url === 'string' ? linkAddress(h.url, linkPort) : null;
  const addresses = Array.isArray(h.addresses)
    ? h.addresses.filter((a): a is string => typeof a === 'string')
    : old
      ? [`${hostOf(old)}:${linkPort}`]
      : [];
  return {
    id: h.id,
    name: h.name,
    linkPort,
    addresses,
    scopes: Array.isArray(h.scopes) ? h.scopes : [],
    createdAt: Number(h.createdAt) || 0,
    lastUsedAt: Number(h.lastUsedAt) || 0,
    showSongs: h.showSongs,
  };
}

const withFirst = (address: string, others: string[]): string[] =>
  [address, ...others.filter((a) => a !== address)].slice(0, MAX_ADDRESSES);

/**
 * The hosts that remember this one (ADR-0015 decision 4, amendment), with their addresses, in
 * `share-hosts.json`. Their pinned fingerprints are in the trust store next to it.
 */
export class HostStore {
  /** Ids of hosts that did not answer the last time, in memory. */
  private readonly unreachable = new Set<string>();

  constructor(
    private readonly dir: () => string = melodiqStateDir,
    private readonly now: () => number = Date.now,
  ) {}

  /** The folder of this file, of this host's identity and of its trust store. */
  stateDir(): string {
    return this.dir();
  }

  private file(): string {
    return path.join(this.dir(), 'share-hosts.json');
  }

  private read(): HostFile {
    const raw = readStateFile(this.file());
    const stored = Array.isArray(raw.hosts) ? (raw.hosts as Stored[]) : [];
    const state = {
      deviceId: typeof raw.deviceId === 'string' ? raw.deviceId : crypto.randomUUID(),
      hosts: stored.map(parseHost).filter((h): h is RememberedHost => h !== null),
    };
    // the bearer secret of an older version goes at once
    if (stored.some((h) => h?.secret !== undefined)) writeStateFile(this.file(), state);
    return state;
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
    return this.read().hosts.map(
      ({ id, name, addresses, scopes, createdAt, lastUsedAt, showSongs }) => ({
        id,
        name,
        url: addresses[0] ?? '',
        addresses,
        scopes,
        createdAt,
        lastUsedAt,
        showSongs: showSongs !== false,
        away: this.unreachable.has(id),
      }),
    );
  }

  /** Adds or replaces the entry of this host; `address` is where it was just paired. */
  save(host: Pick<RememberedHost, 'id' | 'name' | 'scopes' | 'linkPort'>, address: string): void {
    const state = this.read();
    const now = this.now();
    // pairing again keeps the owner's choice about its songs, and the addresses
    const before = state.hosts.find((h) => h.id === host.id);
    state.hosts = [
      ...state.hosts.filter((h) => h.id !== host.id),
      {
        ...host,
        showSongs: before?.showSongs,
        addresses: withFirst(address, before?.addresses ?? []),
        createdAt: now,
        lastUsedAt: now,
      },
    ];
    this.unreachable.delete(host.id);
    writeStateFile(this.file(), state);
  }

  private edit(id: string, change: (host: RememberedHost) => void): boolean {
    const state = this.read();
    const host = state.hosts.find((h) => h.id === id);
    if (!host) return false;
    change(host);
    writeStateFile(this.file(), state);
    return true;
  }

  /** An address the owner typed: kept, and tried first. */
  addAddress(id: string, address: string): void {
    this.edit(id, (host) => {
      host.addresses = withFirst(address, host.addresses);
    });
  }

  /** Notes a successful connection: this address is tried first from now on. */
  used(id: string, address: string): void {
    this.unreachable.delete(id);
    this.edit(id, (host) => {
      host.addresses = withFirst(address, host.addresses);
      host.lastUsedAt = this.now();
    });
  }

  /** No address of this host answered. */
  away(id: string): void {
    this.unreachable.add(id);
  }

  /** Whether this host's songs appear in the library; false when there is no such host. */
  setShowSongs(id: string, showSongs: boolean): boolean {
    return this.edit(id, (host) => {
      host.showSongs = showSongs;
    });
  }

  forget(id: string): boolean {
    const state = this.read();
    const kept = state.hosts.filter((h) => h.id !== id);
    if (kept.length === state.hosts.length) return false;
    this.unreachable.delete(id);
    writeStateFile(this.file(), { ...state, hosts: kept });
    return true;
  }
}

export const hostStore = new HostStore();
