/**
 * Hosts on the same network find each other with multicast DNS service discovery. While it runs
 * it listens for records, and announces this host unless the owner turned that off.
 */
import { normalizeAddress, isLanAddress } from '../../plugins/share/lan';
import { localNetworkAddresses } from '../../utils/lanInterface';
import { trustStore } from '../hostLink/trustStore';
import { decodeMessage, encodeMessage } from './dnsMessage';
import { FoundHosts, type FoundHost } from './foundHosts';
import {
  announcement,
  asksForHosts,
  foundRecords,
  hostQuery,
  MAX_TTL,
  type Announcement,
} from './record';
import { DiscoverySettings, discoveryAllowed } from './settings';
import { udpTransport, type Sender, type Transport } from './transport';

const EVERY_MS = 60_000;
/** Queries, and answers to them, no more often than this. */
const AT_MOST_MS = 1_000;
const MDNS_PORT = 5353;

export interface DiscoveryOptions {
  transport?: () => Promise<Transport>;
  /** The addresses of this device's interfaces in local networks. */
  interfaces?: () => string[];
  settings?: Pick<DiscoverySettings, 'announce' | 'setAnnounce'>;
  /** Whether this key belongs to a paired host: its records are never crowded out. */
  isPaired?: (fingerprint: string) => boolean;
  allowed?: () => boolean;
  now?: () => number;
  /** How long a search for a host that does not answer waits for records. */
  waitMs?: number;
}

const paired = (fingerprint: string): boolean =>
  trustStore.list().some((h) => h.fingerprint === fingerprint && !h.pending);

export class HostDiscovery {
  private readonly found: FoundHosts;
  private readonly options: Required<Omit<DiscoveryOptions, 'now'>>;
  private readonly now: () => number;
  private transport: Transport | null = null;
  private self: Announcement | null = null;
  private timer: NodeJS.Timeout | null = null;
  private askedAt = -Infinity;
  private answeredAt = -Infinity;

  constructor({ now = Date.now, ...options }: DiscoveryOptions = {}) {
    this.options = {
      transport: udpTransport,
      interfaces: localNetworkAddresses,
      settings: new DiscoverySettings(),
      isPaired: paired,
      allowed: discoveryAllowed,
      waitMs: 1_500,
      ...options,
    };
    this.now = now;
    this.found = new FoundHosts(this.options.isPaired, now);
  }

  /** Whether it listens: the port is open and nothing forbids it. */
  get running(): boolean {
    return this.transport !== null;
  }

  get canAnnounce(): boolean {
    return this.running && this.self !== null;
  }

  get announces(): boolean {
    return this.options.settings.announce();
  }

  /**
   * `self` is null when this host has no port for paired hosts: it then only looks. Never throws:
   * the server goes on without discovery, and addresses are typed.
   */
  async start(self: Announcement | null): Promise<void> {
    if (this.transport || !this.options.allowed()) return;
    try {
      this.transport = await this.options.transport();
    } catch (e: unknown) {
      const why = e instanceof Error ? e.message : String(e);
      console.warn(`[Discovery] Hosts on this network cannot be found: ${why}`);
      return;
    }
    this.self = self;
    this.transport.onMessage((message, from) => this.receive(message, from));
    this.tick();
    this.timer = setInterval(() => this.tick(), EVERY_MS);
    this.timer.unref();
  }

  private tick(): void {
    this.transport?.join(this.options.interfaces());
    this.announce(MAX_TTL);
    this.search();
  }

  private announce(ttl: number): Promise<void> {
    if (!this.transport || !this.self || !this.announces) return Promise.resolve();
    const interfaces = this.options.interfaces();
    // one message each: only the address of that network belongs in it
    return Promise.all(
      interfaces.map((address) =>
        this.transport?.send(encodeMessage(announcement(this.self!, [address], ttl)), [address]),
      ),
    ).then(() => undefined);
  }

  /** Asks the hosts on the network to answer. */
  search(): void {
    const now = this.now();
    if (!this.transport || now - this.askedAt < AT_MOST_MS) return;
    this.askedAt = now;
    this.transport.join(this.options.interfaces());
    void this.transport.send(encodeMessage(hostQuery()), this.options.interfaces());
  }

  /** Searches and gives the answers a moment to arrive. */
  async lookAgain(): Promise<void> {
    if (!this.transport) return;
    this.search();
    await new Promise((resolve) => setTimeout(resolve, this.options.waitMs));
  }

  private receive(data: Buffer, from: Sender): void {
    const address = normalizeAddress(from.address);
    // multicast DNS answers come from its port, from the same network
    if (from.port !== MDNS_PORT || !isLanAddress(address)) return;
    const message = decodeMessage(data);
    if (!message) return;
    if (asksForHosts(message) && this.now() - this.answeredAt >= AT_MOST_MS) {
      this.answeredAt = this.now();
      void this.announce(MAX_TTL);
    }
    for (const record of foundRecords(message)) {
      if (record.fingerprint !== this.self?.fingerprint) this.found.add(record, address);
    }
  }

  list(): FoundHost[] {
    return this.found.list();
  }

  /** Where this key was heard of; the TLS connection has to prove it. */
  linkAddresses(fingerprint: string): string[] {
    return this.found.linkAddresses(fingerprint);
  }

  /** The owner's switch. Turning it off takes the announcement back at once. */
  async setAnnounce(announce: boolean): Promise<void> {
    if (!announce) await this.announce(0);
    this.options.settings.setAnnounce(announce);
    if (announce) await this.announce(MAX_TTL);
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    await this.announce(0);
    const transport = this.transport;
    this.transport = null;
    this.found.clear();
    await transport?.close();
  }
}

export const hostDiscovery = new HostDiscovery();
