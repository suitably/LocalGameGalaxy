/**
 * In-memory stand-in for the `mqtt` package in tests [ID: MODULES-SYNC-FAKE-BROKER]
 *
 * `vi.mock('mqtt', async () => (await import('…/fakeMqttBroker')).fakeMqttModule)` makes every
 * `MqttMailboxService` talk to `fakeBroker`, which records the raw wire payloads a broker-side
 * subscriber would see and can deliver them to every client (other "devices"). It is one broker:
 * the first URL a test connects to. Every other URL of the service's list is unreachable.
 *
 * With `fakeBroker.live = true` it passes messages on by itself like a real one: to the clients
 * that subscribed, and the retained one of a topic to everybody who subscribes later.
 */
import { parseEncryptedEnvelope } from '../roomCrypto';

export interface BrokerMessage {
  topic: string;
  payload: string;
  retain: boolean;
}

/** On the way to a client: longer than it takes to read or save a game on the device. */
const LATENCY_MS = 100;

type Handler = (...args: unknown[]) => unknown;

class FakeMqttClient {
  connected: boolean;
  private handlers = new Map<string, Handler[]>();

  constructor(connected: boolean) {
    this.connected = connected;
  }
  on(event: string, handler: Handler): this {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler]);
    return this;
  }
  once(event: string, handler: Handler): this {
    return this.on(event, handler);
  }
  private readonly topics = new Set<string>();

  subscribe(topic: string): this {
    this.topics.add(topic);
    const kept =
      fakeBroker.live &&
      fakeBroker
        .on(topic)
        .filter((m) => m.retain)
        .at(-1);
    if (kept) this.receive(kept);
    return this;
  }
  unsubscribe(topic: string): this {
    this.topics.delete(topic);
    return this;
  }
  end(): this {
    return this;
  }
  reconnect(): this {
    return this;
  }
  hasTopic(topic: string): boolean {
    return this.topics.has(topic);
  }
  /** Passes a message on, if this client subscribed to its topic. */
  receive({ topic, payload }: BrokerMessage): void {
    if (!this.connected || !this.topics.has(topic)) return;
    const handled = new Promise<void>((done) => setTimeout(done, fakeBroker.latencyMs))
      .then(() => Promise.all(this.emit('message', topic, wire(payload))))
      .finally(() => inFlight.delete(handled));
    inFlight.add(handled);
  }
  publish(topic: string, payload: string, opts: { retain?: boolean }, cb?: (err?: Error) => void) {
    const message = { topic, payload: String(payload), retain: opts?.retain === true };
    fakeBroker.published.push(message);
    cb?.();
    if (fakeBroker.live) for (const client of fakeBroker.clients) client.receive(message);
    return this;
  }
  /** Cuts or restores the internet of this device; the broker forgets who was gone. */
  setOnline(online: boolean): void {
    this.connected = online;
    if (!online) this.topics.clear();
    this.emit(online ? 'connect' : 'close');
  }
  /** Returns what the handlers return; async ones are done when that resolves. */
  emit(event: string, ...args: unknown[]): unknown[] {
    return (this.handlers.get(event) ?? []).map((handler) => handler(...args));
  }
}

/** Messages on the way to a client or being handled there. */
const inFlight = new Set<Promise<unknown>>();

const wire = (payload: string) => ({ length: payload.length, toString: () => payload });

export const fakeBroker = {
  live: false,
  /** Raise it to act on a phone before the kept message arrives. */
  latencyMs: LATENCY_MS,
  published: [] as BrokerMessage[],
  clients: [] as FakeMqttClient[],
  url: null as string | null,
  reset(): void {
    this.published = [];
    this.latencyMs = LATENCY_MS;
  },
  on(topic: string): BrokerMessage[] {
    return this.published.filter((m) => m.topic === topic);
  },
  /** Whether an open app listens to `topic`: with `live`, the kept message is then on its way. */
  isSubscribed(topic: string): boolean {
    return this.clients.some((client) => client.hasTopic(topic));
  },
  /** With `live`: resolves when every message has arrived and its handlers are done. */
  async idle(): Promise<void> {
    while (inFlight.size > 0) await Promise.all(inFlight);
  },
  /** Cuts or restores the internet of every device. */
  setOnline(online: boolean): void {
    for (const client of this.clients) client.setOnline(online);
  },
  /** The connection of the open app breaks during its next message, which is lost, and comes back. */
  async breakDuring(publish: () => Promise<unknown>): Promise<void> {
    const [client] = this.clients;
    const { publish: works } = client;
    client.publish = (_topic, _payload, _options, done) => {
      done?.(new Error('connection lost'));
      return client;
    };
    await publish();
    client.publish = works;
    client.setOnline(false);
    client.setOnline(true);
  },
  /** Delivers a raw payload on `topic` to every client, as the broker would. */
  deliver(topic: string, payload: string): void {
    for (const client of this.clients) client.emit('message', topic, wire(payload));
  },
};

export const fakeMqttModule = {
  default: {
    connect: (url: string) => {
      fakeBroker.url ??= url;
      const client = new FakeMqttClient(url === fakeBroker.url);
      if (client.connected) fakeBroker.clients.push(client);
      if (client.connected && fakeBroker.live) queueMicrotask(() => client.emit('connect'));
      return client;
    },
  },
};

/** True when a broker-side subscriber sees an encrypted envelope and none of `secrets`. */
export function isCiphertextOnly(message: BrokerMessage, secrets: string[]): boolean {
  return (
    parseEncryptedEnvelope(message.payload) !== null &&
    secrets.every((secret) => !message.payload.includes(secret))
  );
}
