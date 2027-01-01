/**
 * The hosts heard of lately, in memory only. Anyone on the network can send records, so there is
 * a cap, and entries expire. Nothing here is stored, and nothing here changes a pairing.
 */
import type { FoundRecord } from './record';

/** Hosts this one does not know that are kept at once; paired ones do not count. */
export const MAX_FOUND = 32;
/** Addresses kept for one fingerprint. */
export const MAX_ADDRESSES = 4;

export interface FoundHost {
  fingerprint: string;
  name: string;
  /** The address the record came from. */
  address: string;
  linkPort: number;
  plainPort: number;
}

type Entry = FoundHost & { until: number };

export class FoundHosts {
  /** By fingerprint; the entries of one are in the order they were heard, newest last. */
  private readonly hosts = new Map<string, Entry[]>();

  constructor(
    private readonly isPaired: (fingerprint: string) => boolean = () => false,
    private readonly now: () => number = Date.now,
  ) {}

  private drop(): void {
    const now = this.now();
    for (const [fingerprint, entries] of this.hosts) {
      const live = entries.filter((e) => e.until > now);
      if (live.length) this.hosts.set(fingerprint, live);
      else this.hosts.delete(fingerprint);
    }
  }

  /** `address` is the sender of the packet, never a value out of the record. */
  add({ ttl, ...record }: FoundRecord, address: string): void {
    this.drop();
    const { fingerprint } = record;
    const others = (this.hosts.get(fingerprint) ?? []).filter((e) => e.address !== address);
    if (ttl <= 0) {
      // a goodbye takes back only what came from the same sender
      if (others.length) this.hosts.set(fingerprint, others);
      else this.hosts.delete(fingerprint);
      return;
    }
    if (!this.hosts.has(fingerprint) && !this.isPaired(fingerprint)) {
      const strangers = [...this.hosts.keys()].filter((f) => !this.isPaired(f));
      if (strangers.length >= MAX_FOUND) return;
    }
    const entry = { ...record, address, until: this.now() + ttl * 1000 };
    this.hosts.set(fingerprint, [...others, entry].slice(-MAX_ADDRESSES));
  }

  /** One row per host, where it was heard last. */
  list(): FoundHost[] {
    this.drop();
    return [...this.hosts.values()]
      .map((entries) => {
        const { fingerprint, name, address, linkPort, plainPort } = entries[entries.length - 1];
        return { fingerprint, name, address, linkPort, plainPort };
      })
      .sort((a, b) => a.name.localeCompare(b.name) || a.address.localeCompare(b.address));
  }

  /** `host:port` of the TLS port at every address heard for this key, the newest first. */
  linkAddresses(fingerprint: string): string[] {
    this.drop();
    return (this.hosts.get(fingerprint) ?? []).map((e) => `${e.address}:${e.linkPort}`).reverse();
  }

  clear(): void {
    this.hosts.clear();
  }
}
