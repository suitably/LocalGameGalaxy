/** #2194: whoever records an encrypted message at the broker cannot have it carried out again. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storage } from '../../lib/storage';
import { MqttMailboxService } from './MqttMailboxService';
import { decompressText, type MqttEnvelope } from './mailboxEnvelope';
import { decryptPayload, encryptPayload, generateRoomKey } from './roomCrypto';
import { fakeBroker } from './testing/fakeMqttBroker';

vi.mock('mqtt', async () => (await import('./testing/fakeMqttBroker')).fakeMqttModule);

type Msg = { move?: number; state?: number };
const PREFIX = 'lgg/replay';
const TOPIC = `${PREFIX}/ch`;
const KEY = generateRoomKey();

const device = () =>
  new MqttMailboxService<Msg>({
    topicPrefix: PREFIX,
    keyFor: () => KEY,
    retain: (msg) => msg.state !== undefined,
  });

/** What a stranger subscribed at the broker has recorded, oldest first. */
const recorded = () => fakeBroker.on(TOPIC).map((m) => m.payload);

describe('MqttMailboxService against repeated messages', () => {
  let devices: MqttMailboxService<Msg>[];
  let guest: MqttMailboxService<Msg>;

  /** Another device than the guest, so with a storage of its own; `reload` keeps it. */
  const open = ({ reload = false } = {}) => {
    if (!reload) storage.clear();
    const mailbox = device();
    const seen: Msg[] = [];
    mailbox.subscribe('ch', (msg) => void seen.push(msg));
    devices.push(mailbox);
    return { mailbox, seen };
  };
  const deliver = async (...wires: string[]) => {
    for (const wire of wires) {
      const message = { length: wire.length, toString: () => wire };
      await Promise.all(fakeBroker.clients.flatMap((c) => c.emit('message', TOPIC, message)));
    }
  };
  const moves = async (from: number, to: number) => {
    for (let move = from; move <= to; move++) await guest.publish('ch', { move });
  };

  beforeEach(() => {
    fakeBroker.reset();
    fakeBroker.clients = [];
    devices = [];
    guest = device();
    devices.push(guest);
  });
  afterEach(() => {
    vi.useRealTimers();
    devices.forEach((d) => d.disconnect());
  });

  it('drops a move that comes again after more than 64 others', async () => {
    await moves(1, 66);
    const host = open();
    await deliver(...recorded());
    await deliver(recorded()[0]);
    expect(host.seen.map((m) => m.move)).toEqual(Array.from({ length: 66 }, (_, i) => i + 1));
  });

  it('drops a move that comes again after the host page was reloaded', async () => {
    await moves(1, 3);
    const before = open();
    await deliver(...recorded());
    before.mailbox.disconnect();

    const after = open({ reload: true });
    await deliver(...recorded());
    expect(after.seen).toEqual([]);
    await moves(4, 4);
    await deliver(recorded()[3]);
    expect(after.seen).toEqual([{ move: 4 }]);
  });

  it("drops this device's own messages from before its reload", async () => {
    await moves(1, 1);
    guest.disconnect();
    const after = open({ reload: true });
    await deliver(recorded()[0]);
    expect(after.seen).toEqual([]);
  });

  it('takes the messages of a page that was loaded anew', async () => {
    await moves(1, 3);
    const host = open();
    await deliver(...recorded());
    guest = device();
    devices.push(guest);
    await moves(4, 4);
    await deliver(recorded()[3]);
    expect(host.seen.at(-1)).toEqual({ move: 4 });
  });

  it('takes a move once that a slower broker delivers after the next one', async () => {
    await moves(1, 3);
    const host = open();
    const [first, second, third] = recorded();
    await deliver(first, third, second, second, first, third);
    expect(host.seen.map((m) => m.move)).toEqual([1, 3, 2]);
  });

  it('drops a move that this device missed, once it is no longer on its way', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    await moves(1, 3);
    const host = open();
    const [first, second, third] = recorded();
    await deliver(first, third);
    vi.setSystemTime(Date.now() + 121_000);
    await deliver(second);
    expect(host.seen.map((m) => m.move)).toEqual([1, 3]);
  });

  it('gives the kept state to a page that was loaded anew', async () => {
    await guest.publish('ch', { state: 1 });
    await moves(1, 1);
    const before = open();
    await deliver(...recorded());
    before.mailbox.disconnect();
    const after = open({ reload: true });
    await deliver(...recorded());
    expect(after.seen).toEqual([{ state: 1 }]);
  });

  /** As versions before #2194 sent it, or as somebody who has the key can send it. */
  const withoutNumber = async (wire: string) => {
    const text = decompressText((await decryptPayload(wire, KEY)) ?? '');
    const envelope = JSON.parse(text) as MqttEnvelope<Msg>;
    delete envelope.number;
    return encryptPayload(JSON.stringify(envelope), KEY);
  };

  it('drops a move without a number and takes the numbered one after it (#2225)', async () => {
    await moves(1, 2);
    const [first, second] = recorded();
    const host = open();
    await deliver(await withoutNumber(first), second);
    expect(host.seen).toEqual([{ move: 2 }]);
  });

  it('takes a kept state, which never has a number, once', async () => {
    await guest.publish('ch', { state: 1 });
    const [state] = recorded();
    const text = decompressText((await decryptPayload(state, KEY)) ?? '');
    expect(JSON.parse(text)).not.toHaveProperty('number');
    const host = open();
    await deliver(state, state);
    expect(host.seen).toEqual([{ state: 1 }]);
  });
});
