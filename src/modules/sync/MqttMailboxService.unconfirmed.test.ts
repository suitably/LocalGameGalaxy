/**
 * The installed mqtt.js against a small broker in memory, no network: it sends an unconfirmed message
 * again on the next connection by itself, unless the mailbox takes it back (#2305).
 */
import { Duplex } from 'node:stream';
import type * as Mqtt from 'mqtt';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { MqttMailboxService } from './MqttMailboxService';
import { readEnvelope, TEST_KEY } from './testing/readableCrypto';

const [CONNECT, PUBLISH, SUBSCRIBE] = [1, 3, 8];

/** Splits what a client sent into packets: type and body. Returns the incomplete rest. */
function readPackets(data: Buffer, take: (type: number, body: Buffer) => void): Buffer {
  let start = 0;
  while (start < data.length) {
    let [length, at, shift] = [0, start + 1, 0];
    do {
      if (at >= data.length) return data.subarray(start);
      length |= (data[at] & 0x7f) << shift;
      shift += 7;
    } while (data[at++] & 0x80);
    if (at + length > data.length) return data.subarray(start);
    take(data[start] >> 4, data.subarray(at, at + length));
    start = at + length;
  }
  return Buffer.alloc(0);
}

/** The turns the broker got, per connection. */
let turns: number[][];
let connections: Duplex[];
/** Whether the broker confirms what it gets. */
let confirms: boolean;

/** A connection to the broker, as mqtt.js sees it. */
function openConnection(): Duplex {
  const got: number[] = [];
  let rest: Buffer = Buffer.alloc(0);
  const answer = (...bytes: number[]) => void connection.push(Buffer.from(bytes));
  const take = (type: number, body: Buffer) => {
    if (type === CONNECT) answer(0x20, 2, 0, 0);
    if (type === SUBSCRIBE) answer(0x90, 3, body[0], body[1], 1);
    if (type !== PUBLISH) return;
    const idAt = 2 + body.readUInt16BE(0);
    const { payload } = JSON.parse(readEnvelope(body.subarray(idAt + 2).toString())) as {
      payload: { turn: number };
    };
    got.push(payload.turn);
    if (confirms) answer(0x40, 2, body[idAt], body[idAt + 1]);
  };
  const connection = new Duplex({
    read: () => undefined,
    write(data: Buffer, _encoding, done) {
      rest = readPackets(Buffer.concat([rest, data]), take);
      done();
    },
  });
  turns.push(got);
  connections.push(connection);
  return connection;
}

vi.mock('./roomCrypto', async (original) =>
  (await import('./testing/readableCrypto')).withReadableCrypto(original),
);
vi.mock('mqtt', async (importOriginal) => {
  const { MqttClient } = await importOriginal<typeof Mqtt>();
  const connect = (_url: string, options: Mqtt.IClientOptions) =>
    new MqttClient(() => openConnection() as unknown as Mqtt.IStream, {
      ...options,
      reconnectPeriod: 20,
    });
  return { default: { connect } };
});

let mailbox: MqttMailboxService<{ turn: number }>;

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  [turns, connections, confirms] = [[], [], false];
  mailbox = new MqttMailboxService<{ turn: number }>({
    topicPrefix: 'lgg/unconfirmed',
    brokerUrls: ['wss://a.example/mqtt'],
    useCompression: false,
    keyFor: () => TEST_KEY,
    retain: () => true,
  });
});
afterEach(() => {
  mailbox.disconnect();
  vi.restoreAllMocks();
});

/** Publishes turn 1 on a connection that ends unconfirmed; resolves on the next connection. */
async function loseConfirmation(): Promise<{ published: Promise<boolean> }> {
  mailbox.subscribe('g', () => undefined);
  await vi.waitFor(() => expect(mailbox.disconnectedSince).toBeNull());
  const published = mailbox.publish('g', { turn: 1 });
  await vi.waitFor(() => expect(turns).toEqual([[1]]));
  confirms = true;
  connections[0].destroy();
  await vi.waitFor(() => expect(turns).toHaveLength(2));
  await vi.waitFor(() => expect(mailbox.disconnectedSince).toBeNull());
  return { published };
}

it('takes an unconfirmed state back and tells the listener instead', async () => {
  const missed = vi.fn();
  mailbox.leaveMissedTo(missed);
  const { published } = await loseConfirmation();
  await expect(published).resolves.toBe(false);
  await vi.waitFor(() => expect(missed).toHaveBeenCalledWith('g'));
  // Comes after everything mqtt.js would have sent by itself.
  await expect(mailbox.publish('g', { turn: 2 })).resolves.toBe(true);
  expect(turns).toEqual([[1], [2]]);
});

it('leaves the repeat to mqtt.js where only this device writes the state', async () => {
  const { published } = await loseConfirmation();
  await expect(published).resolves.toBe(true);
  expect(turns).toEqual([[1], [1]]);
});
