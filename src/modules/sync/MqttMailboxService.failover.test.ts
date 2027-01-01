import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storage } from '../../lib/storage';
import { MqttMailboxService } from './MqttMailboxService';
import { readEnvelope, TEST_KEY } from './testing/readableCrypto';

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
vi.mock('./roomCrypto', async (original) =>
  (await import('./testing/readableCrypto')).withReadableCrypto(original),
);
vi.mock('mqtt', () => ({
  default: {
    connect: (url: string) => {
      const client = new StubClient(url);
      clients.push(client);
      return client;
    },
  },
}));

type Msg = { kind: 'state' | 'view' | 'ping'; n: number };
const A = 'wss://a.example/mqtt';
const B = 'wss://b.example/mqtt';
const TOPIC = 'lgg/fo/ch';

function device() {
  // Not the storage of the device before it: the numbers in it count for one device (#2194).
  storage.clear();
  const service = new MqttMailboxService<Msg>({
    topicPrefix: 'lgg/fo',
    brokerUrls: [A, B],
    useCompression: false,
    keyFor: () => TEST_KEY,
    retain: (m) => m.kind === 'state',
    newestOf: (m) => (m.kind === 'view' ? 'view' : null),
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
    const sent = vi.fn();
    service.onSent(sent);
    a.goOnline();
    await service.publish('ch', { kind: 'state', n: 1 });
    await service.publish('ch', { kind: 'state', n: 2 });
    await service.publish('ch', { kind: 'ping', n: 3 });
    expect(b.sent).toHaveLength(0);
    b.goOnline();
    expect(b.sent).toEqual([{ topic: TOPIC, wire: a.sent[1].wire, retain: true }]);
    expect(sent).toHaveBeenCalledTimes(4);
    expect(sent).toHaveBeenLastCalledWith('ch', { kind: 'state', n: 2 }); // told for `b` as well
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

describe('MqttMailboxService without internet (#1304)', () => {
  const sentBy = (client: StubClient) =>
    client.sent.map(({ wire }) => {
      const { kind, n } = (JSON.parse(readEnvelope(wire)) as { payload: Msg }).payload;
      return `${kind} ${n}`;
    });

  beforeEach(() => {
    clients.length = 0;
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it('sends one state per topic after an hour offline, not everything that was said', async () => {
    const { service, a, b } = device();
    a.goOnline();
    b.goOnline();
    a.goOffline();
    b.goOffline();
    for (let n = 1; n <= 1200; n++) {
      void service.publish('ch', { kind: 'ping', n });
      void service.publish('ch', { kind: 'state', n });
      void service.publish('ch', { kind: 'view', n });
      await vi.advanceTimersByTimeAsync(3000);
    }
    await vi.advanceTimersByTimeAsync(10_000);
    a.goOnline();
    expect(sentBy(a)).toEqual(['state 1200', 'view 1200']);
    b.goOnline();
    expect(sentBy(b)).toEqual(['state 1200']);
  });

  it('sends what was published just before the first connection, in order', async () => {
    const { service, a } = device();
    const sent = [
      service.publish('ch', { kind: 'ping', n: 1 }),
      service.publish('ch', { kind: 'state', n: 2 }),
      service.publish('ch', { kind: 'state', n: 3 }),
      service.publish('ch', { kind: 'ping', n: 4 }),
    ];
    await vi.advanceTimersByTimeAsync(9000);
    a.goOnline();
    expect(sentBy(a)).toEqual(['ping 1', 'state 3', 'ping 4']);
    expect(await Promise.all(sent)).toEqual([true, false, true, true]);
  });

  it('answers the sender after a short time and still sends the state later', async () => {
    const { service, a } = device();
    const state = service.publish('ch', { kind: 'state', n: 1 });
    const ping = service.publish('ch', { kind: 'ping', n: 2 });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await Promise.all([state, ping])).toEqual([false, false]);
    a.goOnline();
    expect(sentBy(a)).toEqual(['state 1']);
  });

  it('tells once per outage that a broker is back', () => {
    const { service, a, b } = device();
    const back = vi.fn();
    service.onBack(back);
    a.goOnline();
    b.goOnline();
    // One broker left, and a failed attempt to reach the other.
    a.goOffline();
    a.goOffline();
    a.goOnline();
    expect(back).not.toHaveBeenCalled();
    a.goOffline();
    b.goOffline();
    a.goOffline();
    a.goOnline();
    b.goOnline();
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('tells it after the first connection only if messages were dropped before', async () => {
    const { service, a } = device();
    const back = vi.fn();
    const stop = service.onBack(back);
    void service.publish('ch', { kind: 'state', n: 1 });
    void service.publish('ch', { kind: 'ping', n: 2 });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(back).not.toHaveBeenCalled();
    a.goOnline();
    expect(back).toHaveBeenCalledTimes(1);
    stop();
    a.goOffline();
    a.goOnline();
    expect(back).toHaveBeenCalledTimes(1);
  });

  it('does not follow a new state with an older one missed before', async () => {
    const { service, a } = device();
    void service.publish('ch', { kind: 'state', n: 1 });
    await vi.advanceTimersByTimeAsync(0);
    // mqtt.js is connected a moment before it says so.
    a.connected = true;
    await service.publish('ch', { kind: 'state', n: 2 });
    a.goOnline();
    expect(sentBy(a)).toEqual(['state 2']);
  });
});
