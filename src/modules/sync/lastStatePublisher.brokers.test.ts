/** Games over days with two brokers, one of them out of reach for a while (#2274). */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { storage } from '../../lib/storage';
import { LastStatePublisher, SETTLE_MS, SILENT_MS } from './lastStatePublisher';
import { MqttMailboxService } from './MqttMailboxService';

type Handler = (...args: unknown[]) => void;
type State = { turn: number };
const [A, B] = ['wss://a.example/mqtt', 'wss://b.example/mqtt'];
const TOPIC = 'lgg/days/g';

/** A broker with its kept messages; it delivers at once. */
class Broker {
  readonly kept = new Map<string, string>();
  readonly clients = new Set<Client>();

  /** The turn of the state somebody who opens the game here gets. */
  get turn(): number | null {
    const wire = this.kept.get(TOPIC);
    return wire ? (JSON.parse(wire) as { payload: State }).payload.turn : null;
  }
}

class Client {
  connected = false;
  private readonly topics = new Set<string>();
  private readonly handlers = new Map<string, Handler[]>();
  private readonly broker: Broker;

  constructor(broker: Broker) {
    this.broker = broker;
    broker.clients.add(this);
  }
  on(event: string, handler: Handler): this {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler]);
    return this;
  }
  subscribe(topic: string): void {
    this.topics.add(topic);
    const kept = this.broker.kept.get(topic);
    if (kept) this.receive(topic, kept);
  }
  unsubscribe(topic: string): void {
    this.topics.delete(topic);
  }
  publish(topic: string, wire: string, _options: unknown, done: () => void): void {
    this.broker.kept.set(topic, wire);
    for (const client of this.broker.clients) client.receive(topic, wire);
    done();
  }
  setOnline(online: boolean): void {
    this.connected = online;
    if (!online) this.topics.clear();
    this.emit(online ? 'connect' : 'close');
  }
  private receive(topic: string, wire: string): void {
    if (this.connected && this.topics.has(topic)) this.emit('message', topic, wire);
  }
  private emit(event: string, ...args: unknown[]): void {
    for (const handler of this.handlers.get(event) ?? []) handler(...args);
  }
}

const net = vi.hoisted(() => ({ brokers: new Map<string, unknown>(), opened: [] as unknown[] }));
vi.mock('mqtt', () => ({
  default: {
    connect: (url: string) => {
      const client = new Client(net.brokers.get(url) as Broker);
      net.opened.push(client);
      return client;
    },
  },
}));

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);
let a: Broker;
let b: Broker;

beforeEach(() => {
  vi.useFakeTimers();
  [a, b] = [new Broker(), new Broker()];
  net.brokers = new Map([
    [A, a],
    [B, b],
  ]);
  net.opened = [];
});
afterEach(() => vi.useRealTimers());

/** A device that stores the newest state it knows, wired like the games. */
function device(turn = 0) {
  storage.clear();
  const mailbox = new MqttMailboxService<State>({
    topicPrefix: 'lgg/days',
    brokerUrls: [A, B],
    useCompression: false,
    keyFor: () => null,
    retain: () => true,
  });
  const publisher = new LastStatePublisher<State>({ mailbox, readStored: async () => ({ turn }) });
  const take = (state: State) => {
    const ahead = turn > state.turn;
    turn = Math.max(turn, state.turn);
    publisher.received('g');
    if (ahead) publisher.request('g');
  };
  const listen = () => mailbox.subscribe('g', take);
  /** Shows the list of games, which hears every game in it; returns the way out of the app. */
  const list = () => {
    const end = mailbox.subscribeGlobal(take);
    mailbox.syncSubscribedChannels(['g']);
    return end;
  };
  /** Shows the game; returns the way back to the list. */
  const open = () => {
    const ends = [listen(), publisher.watch('g')];
    return () => ends.forEach((end) => end());
  };
  const move = () => mailbox.publish('g', { turn: ++turn });
  const close = open();
  const [toA, toB] = net.opened.slice(-2) as Client[];
  return { toA, toB, move, open, close, list, turn: () => turn };
}

/** Anna reaches only A and moves, Ben reaches both and answers. */
async function bensAnswer() {
  const anna = device();
  const ben = device();
  anna.toA.setOnline(true);
  ben.toA.setOnline(true);
  ben.toB.setOnline(true);
  await pass(SILENT_MS);
  await anna.move();
  await pass(0);
  return { anna, ben };
}

it('leaves the newer state of another player on a broker that comes back', async () => {
  const { anna, ben } = await bensAnswer();
  await ben.move();
  await pass(0);
  expect([anna.turn(), a.turn, b.turn]).toEqual([2, 2, 2]);
  anna.toB.setOnline(true);
  expect(b.turn).toBe(2);
  await pass(60_000);
  expect([a.turn, b.turn]).toEqual([2, 2]);
});

it('does so after a sleep in which the answer came, whichever broker is back first', async () => {
  const { anna, ben } = await bensAnswer();
  anna.toA.setOnline(false);
  await ben.move();
  anna.toB.setOnline(true);
  expect(b.turn).toBe(2);
  anna.toA.setOnline(true);
  await pass(60_000);
  expect([anna.turn(), a.turn, b.turn]).toEqual([2, 2, 2]);
});

it('gives the broker an own state nobody has answered, also over an older one there', async () => {
  const anna = device();
  anna.toA.setOnline(true);
  anna.toB.setOnline(true);
  await anna.move();
  anna.toB.setOnline(false);
  await anna.move();
  expect([a.turn, b.turn]).toEqual([2, 1]);
  anna.toB.setOnline(true);
  await pass(SILENT_MS);
  expect([a.turn, b.turn]).toEqual([2, 2]);
});

it('gives it the newest state this device knows, also one of another player', async () => {
  const { anna, ben } = await bensAnswer();
  ben.toB.setOnline(false);
  await ben.move();
  expect([a.turn, b.turn]).toEqual([2, null]);
  anna.toB.setOnline(true);
  await pass(SILENT_MS);
  expect(b.turn).toBe(2);
});

it('does so from the list of games, as long as the list hears the others', async () => {
  const { anna, ben } = await bensAnswer();
  anna.close();
  anna.list();
  await ben.move();
  await pass(0);
  anna.toB.setOnline(true);
  await pass(SILENT_MS);
  expect([a.turn, b.turn]).toEqual([2, 2]);
});

it('waits for the next opening when this device no longer hears the others', async () => {
  const { anna, ben } = await bensAnswer();
  anna.close();
  await ben.move();
  ben.toB.setOnline(false);
  await ben.move();
  anna.toB.setOnline(true);
  await pass(60_000);
  expect([anna.turn(), a.turn, b.turn]).toEqual([1, 3, 2]);
  anna.open();
  await pass(SETTLE_MS + SILENT_MS);
  expect([anna.turn(), a.turn, b.turn]).toEqual([3, 3, 3]);
});

it('waits as well after the list was left, and hears the answer on the way back', async () => {
  const { anna, ben } = await bensAnswer();
  anna.close();
  anna.list()();
  await ben.move();
  await pass(0);
  ben.close(); // nobody repairs what Anna's device would send
  anna.toB.setOnline(true);
  await pass(60_000);
  expect([anna.turn(), a.turn, b.turn]).toEqual([1, 2, 2]);
  anna.list();
  await pass(60_000);
  expect([anna.turn(), a.turn, b.turn]).toEqual([2, 2, 2]);
});

it('sends nothing when the list is left before this device is caught up', async () => {
  const { anna, ben } = await bensAnswer();
  anna.close();
  const leave = anna.list();
  anna.toB.setOnline(true);
  await pass(1000);
  leave();
  await ben.move();
  await pass(0);
  ben.close();
  await pass(60_000);
  expect([anna.turn(), a.turn, b.turn]).toEqual([1, 2, 2]);
  anna.open();
  await pass(60_000);
  expect([anna.turn(), a.turn, b.turn]).toEqual([2, 2, 2]);
});
