/**
 * Two brokers with a game over days, for tests [ID: MODULES-SYNC-TWO-BROKERS]
 *
 * `vi.mock('mqtt', async () => (await import('./testing/twoBrokers')).twoBrokersModule)` connects
 * every device (`daysDevice.ts`) to both; the test switches each connection on and off. Apart from
 * the devices because `vi.mock` loads this file while they load the mailbox.
 */
import { readEnvelope } from './readableCrypto';

type Handler = (...args: unknown[]) => void;
type Done = (err?: Error) => void;
export type State = { turn: number };
export const [A, B] = ['wss://a.example/mqtt', 'wss://b.example/mqtt'];
const TOPIC = 'lgg/days/g';

/** A broker with its kept messages; it delivers at once. */
export class Broker {
  /** What happens to a message while the connection hangs: it, or only its confirmation, is lost. */
  hangs: 'message lost' | 'answer lost' | null = null;
  readonly kept = new Map<string, string>();
  readonly clients = new Set<Client>();

  /** The turn of the state somebody who opens the game here gets. */
  get turn(): number | null {
    const wire = this.kept.get(TOPIC);
    return wire ? (JSON.parse(readEnvelope(wire)) as { payload: State }).payload.turn : null;
  }
}

class Client {
  connected = false;
  private readonly topics = new Set<string>();
  private readonly handlers = new Map<string, Handler[]>();
  private readonly broker: Broker;
  /** Like mqtt.js: kept until confirmed, and sent again on the next connection. */
  private readonly outgoing = new Map<number, { send: () => void; done: Done }>();
  private lastId = 0;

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
  publish(topic: string, wire: string, options: { cbStorePut?: () => void }, done: Done): void {
    const id = ++this.lastId;
    const send = () => {
      const { hangs } = this.broker;
      if (hangs !== 'message lost') {
        this.broker.kept.set(topic, wire);
        for (const client of this.broker.clients) client.receive(topic, wire);
      }
      if (hangs === null && this.outgoing.delete(id)) done();
    };
    this.outgoing.set(id, { send, done });
    options.cbStorePut?.();
    send();
  }
  getLastMessageId(): number {
    return this.lastId;
  }
  removeOutgoingMessage(id: number): void {
    const message = this.outgoing.get(id);
    this.outgoing.delete(id);
    message?.done(new Error('Message removed'));
  }
  setOnline(online: boolean): void {
    this.connected = online;
    if (!online) this.topics.clear();
    else for (const { send } of [...this.outgoing.values()]) send();
    this.emit(online ? 'connect' : 'close');
  }
  private receive(topic: string, wire: string): void {
    if (this.connected && this.topics.has(topic)) this.emit('message', topic, wire);
  }
  private emit(event: string, ...args: unknown[]): void {
    for (const handler of this.handlers.get(event) ?? []) handler(...args);
  }
}

/** New ones per test: `reset`. */
export const net = {
  a: new Broker(),
  b: new Broker(),
  opened: [] as Client[],
  reset(): void {
    [this.a, this.b, this.opened] = [new Broker(), new Broker(), []];
  },
};

export const twoBrokersModule = {
  default: {
    connect: (url: string) => {
      const client = new Client(url === A ? net.a : net.b);
      net.opened.push(client);
      return client;
    },
  },
};
