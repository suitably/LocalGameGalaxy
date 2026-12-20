import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MqttMailboxService } from './MqttMailboxService';

type Handler = (...args: unknown[]) => void;

/** A broker connection the test switches on and off. */
class StubClient {
  connected = false;
  sent: { topic: string; wire: string; retain: boolean }[] = [];
  subscribed: string[] = [];
  reconnects = 0;
  private handlers = new Map<string, Handler[]>();

  readonly url: string;
  constructor(url: string) {
    this.url = url;
  }
  on(event: string, handler: Handler): this {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler]);
    return this;
  }
  subscribe(topic: string): this {
    this.subscribed.push(topic);
    return this;
  }
  unsubscribe(): this {
    return this;
  }
  end(): this {
    return this;
  }
  reconnect(): this {
    this.reconnects += 1;
    return this;
  }
  publish(topic: string, wire: string, opts: { retain: boolean }, cb?: (err?: Error) => void) {
    this.sent.push({ topic, wire, retain: opts.retain });
    cb?.();
    return this;
  }
  emit(event: string, ...args: unknown[]): void {
    for (const handler of this.handlers.get(event) ?? []) handler(...args);
  }
  goOnline(): void {
    this.connected = true;
    this.emit('connect');
  }
  goOffline(): void {
    this.connected = false;
    this.emit('close');
  }
  receive(topic: string, wire: string): void {
    this.emit('message', topic, { length: wire.length, toString: () => wire });
  }
}

const clients = vi.hoisted(() => [] as StubClient[]);
vi.mock('mqtt', () => ({
  default: {
    connect: (url: string) => {
      const client = new StubClient(url);
      clients.push(client);
      return client;
    },
  },
}));

type Msg = { kind: 'state' | 'ping'; n: number };
const A = 'wss://a.example/mqtt';
const B = 'wss://b.example/mqtt';
const TOPIC = 'lgg/fo/ch';

function device() {
  const service = new MqttMailboxService<Msg>({
    topicPrefix: 'lgg/fo',
    brokerUrls: [A, B],
    useCompression: false,
    keyFor: () => null,
    retain: (m) => m.kind === 'state',
  });
  const listener = vi.fn();
  service.subscribe('ch', listener);
  const [a, b] = clients.slice(-2);
  return { service, listener, a, b };
}

describe('MqttMailboxService broker failover', () => {
  beforeEach(() => {
    clients.length = 0;
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  it('connects to every listed broker and subscribes on each that answers', () => {
    const { a, b } = device();
    expect([a.url, b.url]).toEqual([A, B]);
    b.goOnline();
    expect(b.subscribed).toEqual([TOPIC]);
    expect(a.subscribed).toEqual([]);
  });

  it('works when the first broker never answers (blocked by a DNS filter)', async () => {
    const { service, listener, a, b } = device();
    a.emit('error', new Error('getaddrinfo ENOTFOUND'));
    b.goOnline();

    await expect(service.publish('ch', { kind: 'ping', n: 1 })).resolves.toBe(true);
    expect(b.sent).toHaveLength(1);
    expect(a.sent).toHaveLength(0);

    const other = device();
    other.b.goOnline();
    await other.service.publish('ch', { kind: 'ping', n: 2 });
    b.receive(TOPIC, other.b.sent[0].wire);
    await vi.waitFor(() => expect(listener).toHaveBeenCalledTimes(1));
    expect(listener.mock.calls[0][0]).toEqual({ kind: 'ping', n: 2 });
  });

  it('publishes on all connected brokers and delivers a message only once', async () => {
    const sender = device();
    sender.a.goOnline();
    sender.b.goOnline();
    await sender.service.publish('ch', { kind: 'ping', n: 1 });
    await sender.service.publish('ch', { kind: 'ping', n: 2 });
    expect(sender.a.sent).toHaveLength(2);
    expect(sender.b.sent).toHaveLength(2);

    const { listener, a, b } = device();
    a.goOnline();
    b.goOnline();
    // Broker A delivers both before broker B delivers its copies.
    for (const { wire } of sender.a.sent) a.receive(TOPIC, wire);
    for (const { wire } of sender.b.sent) b.receive(TOPIC, wire);
    await vi.waitFor(() => expect(listener).toHaveBeenCalledTimes(2));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(listener.mock.calls.map((call) => call[0].n)).toEqual([1, 2]);
  });

  it('queues a publish until the first broker connects', async () => {
    const { service, a, b } = device();
    const done = service.publish('ch', { kind: 'ping', n: 1 });
    await Promise.resolve();
    expect(a.sent.length + b.sent.length).toBe(0);
    b.goOnline();
    await expect(done).resolves.toBe(true);
    expect(b.sent).toHaveLength(1);
    a.goOnline();
    expect(a.sent).toHaveLength(0); // a ping is not replayed on the late broker
  });

  it('gives a broker that comes back the last retained state', async () => {
    const { service, a, b } = device();
    a.goOnline();
    await service.publish('ch', { kind: 'state', n: 1 });
    await service.publish('ch', { kind: 'state', n: 2 });
    await service.publish('ch', { kind: 'ping', n: 3 });
    expect(b.sent).toHaveLength(0);
    b.goOnline();
    expect(b.sent).toEqual([{ topic: TOPIC, wire: a.sent[1].wire, retain: true }]);
  });

  it('reports "down" only while no broker is connected and retries the missing ones', () => {
    const { service, a, b } = device();
    expect(service.disconnectedSince).not.toBeNull();
    b.goOnline();
    expect(service.disconnectedSince).toBeNull();
    a.goOffline();
    expect(service.disconnectedSince).toBeNull();
    service.reconnect();
    expect([a.reconnects, b.reconnects]).toEqual([1, 0]);
    b.goOffline();
    expect(service.disconnectedSince).not.toBeNull();
  });
});
