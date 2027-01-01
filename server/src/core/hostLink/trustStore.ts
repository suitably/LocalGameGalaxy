import path from 'node:path';
// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { melodiqStateDir } from '../../plugins/melodiq/services/stateDir';
import { readStateFile } from '../../plugins/share/stateFile';
import { writeFileAtomic } from '../../utils/atomicWrite';
import { withKeyLock } from '../../utils/keyedLock';

/** A host this one trusts, known by the fingerprint of its public key. */
export interface TrustedHost {
  fingerprint: string;
  name: string;
  /** As for library sharing grants: `pull`, `process`; unknown ones are kept. */
  scopes: string[];
  createdAt: number;
  lastUsedAt: number | null;
}

const FINGERPRINT = /^[0-9a-f]{64}$/;
/** `lastUsedAt` is written at most this often, not on every request. */
const TOUCH_EVERY_MS = 60_000;

const isTrustedHost = (value: unknown): value is TrustedHost => {
  const h = value as Partial<TrustedHost> | null;
  return (
    typeof h?.fingerprint === 'string' &&
    FINGERPRINT.test(h.fingerprint) &&
    typeof h.name === 'string' &&
    Array.isArray(h.scopes) &&
    typeof h.createdAt === 'number'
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

  list(): TrustedHost[] {
    const { hosts } = readStateFile(this.file());
    return Array.isArray(hosts) ? hosts.filter(isTrustedHost) : [];
  }

  find(fingerprint: string): TrustedHost | null {
    return this.list().find((h) => h.fingerprint === fingerprint) ?? null;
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

  /** Trusts a host; an entry with the same fingerprint is replaced. */
  async add(host: Pick<TrustedHost, 'fingerprint' | 'name' | 'scopes'>): Promise<TrustedHost> {
    const { fingerprint, name, scopes } = host;
    if (!FINGERPRINT.test(fingerprint)) throw new Error('Not a key fingerprint.');
    const entry = { fingerprint, name, scopes, createdAt: this.now(), lastUsedAt: null };
    await this.update((hosts) => [...hosts.filter((h) => h.fingerprint !== fingerprint), entry]);
    return entry;
  }

  /** False when the host was not trusted. */
  revoke(fingerprint: string): Promise<boolean> {
    return this.update((hosts) => {
      const kept = hosts.filter((h) => h.fingerprint !== fingerprint);
      return kept.length === hosts.length ? null : kept;
    });
  }

  /** Notes that the host was here; never brings back a revoked one. */
  async touch(fingerprint: string): Promise<void> {
    await this.update((hosts) => {
      const host = hosts.find((h) => h.fingerprint === fingerprint);
      const now = this.now();
      if (!host || (host.lastUsedAt !== null && now - host.lastUsedAt < TOUCH_EVERY_MS)) {
        return null;
      }
      return hosts.map((h) => (h === host ? { ...h, lastUsedAt: now } : h));
    });
  }
}

export const trustStore = new TrustStore();
