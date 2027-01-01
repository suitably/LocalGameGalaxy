import path from 'node:path';
// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { melodiqStateDir } from '../../plugins/melodiq/services/stateDir';
import { readStateFile } from '../../plugins/share/stateFile';
import { writeFileAtomic } from '../../utils/atomicWrite';
import { withKeyLock } from '../../utils/keyedLock';
import { entryState, type PendingPairing } from './entryState';
import { dropPeer } from './peers';

/**
 * `caller`: the other host may call this one with `scopes`. `host`: this host calls the other one
 * and pins its key; that gives the other host no right here.
 */
export type TrustRole = 'caller' | 'host';

/** A host this one trusts, known by the fingerprint of its public key. */
export interface TrustedHost {
  fingerprint: string;
  name: string;
  /** As for library sharing grants: `pull`, `process`; unknown ones are kept. */
  scopes: string[];
  createdAt: number;
  lastUsedAt: number | null;
  role: TrustRole;
  /** The "My devices" entry: the grant's id (`caller`) or the other server's id (`host`). */
  ref?: string;
  /** Set until the user has confirmed the check code. */
  pending?: PendingPairing;
}

export type NewTrustedHost = Pick<TrustedHost, 'fingerprint' | 'name' | 'scopes'> &
  Partial<Pick<TrustedHost, 'role' | 'ref' | 'pending'>>;

export const FINGERPRINT = /^[0-9a-f]{64}$/;
/** `lastUsedAt` is written at most this often, not on every request. */
const TOUCH_EVERY_MS = 60_000;

const isTrustedHost = (value: unknown): value is TrustedHost => {
  const h = value as Partial<TrustedHost> | null;
  return (
    typeof h?.fingerprint === 'string' &&
    FINGERPRINT.test(h.fingerprint) &&
    typeof h.name === 'string' &&
    Array.isArray(h.scopes) &&
    typeof h.createdAt === 'number' &&
    // an unreadable pending state must not count as confirmed
    (h.pending === undefined ||
      (typeof h.pending?.check === 'string' && typeof h.pending.until === 'number'))
  );
};

/** The trusted hosts in `host-link-trust.json`. Every read is from disk: revoking acts at once. */
export class TrustStore {
  constructor(
    private readonly dir: () => string = melodiqStateDir,
    private readonly now: () => number = Date.now,
  ) {}

  private file(): string {
    return path.join(this.dir(), 'host-link-trust.json');
  }

  /** All entries, also unconfirmed and lapsed ones. */
  list(): TrustedHost[] {
    const { hosts } = readStateFile(this.file());
    if (!Array.isArray(hosts)) return [];
    return hosts
      .filter(isTrustedHost)
      .map((h) => ({ ...h, role: h.role === 'host' ? 'host' : 'caller' }));
  }

  /** The confirmed entry of a host that may call this one. */
  find(fingerprint: string): TrustedHost | null {
    // a new pairing that waits stands next to the confirmed one it may replace
    const entry = this.list().find(
      (h) => h.fingerprint === fingerprint && h.role === 'caller' && !h.pending,
    );
    return entry ?? null;
  }

  /** Whether this caller's pairing waits for the owner's confirmation. */
  pendingCaller(fingerprint: string): boolean {
    return this.list().some(
      (h) =>
        h.role === 'caller' &&
        h.fingerprint === fingerprint &&
        entryState(h, this.now()) === 'pending',
    );
  }

  /** The entry of a "My devices" entry, unless its confirmation has lapsed. */
  byRef(role: TrustRole, ref: string): TrustedHost | null {
    const entry = this.list().find((h) => h.role === role && h.ref === ref);
    return entry && entryState(entry, this.now()) !== 'expired' ? entry : null;
  }

  /** One change at a time; `change` returns null when there is nothing to write. */
  private update(change: (hosts: TrustedHost[]) => TrustedHost[] | null): Promise<boolean> {
    return withKeyLock(this.file(), async () => {
      const hosts = change(this.list());
      if (!hosts) return false;
      await writeFileAtomic(this.file(), `${JSON.stringify({ hosts }, null, 2)}\n`, 0o600);
      return true;
    });
  }

  /**
   * Trusts a host; an entry with the same fingerprint or `ref` in the same role is replaced. A
   * caller that still waits replaces no confirmed entry: whoever sends a fingerprint at pairing has
   * not proved to hold its key.
   */
  async add(host: NewTrustedHost): Promise<TrustedHost> {
    const { fingerprint, name, scopes, role = 'caller', ref, pending } = host;
    if (!FINGERPRINT.test(fingerprint)) throw new Error('Not a key fingerprint.');
    const entry: TrustedHost = {
      fingerprint,
      name,
      scopes,
      createdAt: this.now(),
      lastUsedAt: null,
      role,
      ref,
      pending,
    };
    const replaced = (h: TrustedHost) =>
      h.role === role &&
      ((ref && h.ref === ref) ||
        (h.fingerprint === fingerprint && !(role === 'caller' && pending)));
    await this.update((hosts) => [...hosts.filter((h) => !replaced(h)), entry]);
    return entry;
  }

  private async remove(match: (h: TrustedHost) => boolean): Promise<boolean> {
    const gone = new Set<string>();
    const removed = await this.update((hosts) => {
      const kept = hosts.filter((h) => !match(h));
      if (kept.length === hosts.length) return null;
      for (const h of hosts) if (h.role === 'caller' && match(h)) gone.add(h.fingerprint);
      for (const h of kept) if (h.role === 'caller' && !h.pending) gone.delete(h.fingerprint);
      return kept;
    });
    // what it is sending or receiving right now ends too
    gone.forEach(dropPeer);
    return removed;
  }

  /** False when the host was not trusted. */
  revoke(fingerprint: string): Promise<boolean> {
    return this.remove((h) => h.fingerprint === fingerprint);
  }

  removeByRef(role: TrustRole, ref: string): Promise<boolean> {
    return this.remove((h) => h.role === role && h.ref === ref);
  }

  private change(
    role: TrustRole,
    ref: string,
    edit: (h: TrustedHost) => TrustedHost | null,
  ): Promise<boolean> {
    return this.update((hosts) => {
      const host = hosts.find((h) => h.role === role && h.ref === ref);
      const next = host && edit(host);
      return next ? hosts.map((h) => (h === host ? next : h)) : null;
    });
  }

  /** Confirms a pending entry that shows this check code; false when there is none (any more). */
  confirm(role: TrustRole, ref: string, check: string): Promise<boolean> {
    return this.change(role, ref, (h) => {
      // the side that only pins learns of a confirmation that may be older than its own wait
      const lapsed = role === 'caller' && entryState(h, this.now()) === 'expired';
      return h.pending?.check === check && !lapsed ? { ...h, pending: undefined } : null;
    });
  }

  setScopes(role: TrustRole, ref: string, scopes: string[]): Promise<boolean> {
    return this.change(role, ref, (h) => ({ ...h, scopes }));
  }

  /** Notes that the host was here; never brings back a revoked one. */
  async touch(fingerprint: string): Promise<void> {
    await this.update((hosts) => {
      const host = hosts.find(
        (h) => h.fingerprint === fingerprint && h.role === 'caller' && !h.pending,
      );
      const now = this.now();
      if (!host || (host.lastUsedAt !== null && now - host.lastUsedAt < TOUCH_EVERY_MS)) {
        return null;
      }
      return hosts.map((h) => (h === host ? { ...h, lastUsedAt: now } : h));
    });
  }
}

export const trustStore = new TrustStore();
