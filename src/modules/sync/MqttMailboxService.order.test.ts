/** #1489: messages reach the listeners in the order they arrived, one at a time. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MqttMailboxService } from './MqttMailboxService';
import * as roomCrypto from './roomCrypto';
import { fakeBroker } from './testing/fakeMqttBroker';

vi.mock('mqtt', async () => (await import('./testing/fakeMqttBroker')).fakeMqttModule);

type Msg = { n: number };
const PREFIX = 'lgg/order';
const KEY = roomCrypto.generateRoomKey();
const device = () => new MqttMailboxService<Msg>({ topicPrefix: PREFIX, keyFor: () => KEY });

describe('MqttMailboxService receive order', () => {
  let host: MqttMailboxService<Msg>;
  let guest: MqttMailboxService<Msg>;
  const deliverAll = () => {
    for (const { topic, payload } of [...fakeBroker.published]) fakeBroker.deliver(topic, payload);
  };

  beforeEach(() => {
    fakeBroker.reset();
    fakeBroker.clients = [];
    host = device();
    guest = device();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    [host, guest].forEach((d) => d.disconnect());
  });

  it('keeps the order when the first message takes longest to decrypt', async () => {
    const decrypt = roomCrypto.decryptPayload;
    let calls = 0;
    vi.spyOn(roomCrypto, 'decryptPayload').mockImplementation(async (wire, key) => {
      if (calls++ === 0) await new Promise((done) => setTimeout(done, 30));
      return decrypt(wire, key);
    });
    const seen: number[] = [];
    guest.subscribe('ch', ({ n }) => void seen.push(n));
    for (const n of [1, 2, 3]) await host.publish('ch', { n });
    deliverAll();
    await vi.waitFor(() => expect(seen).toHaveLength(3));
    expect(seen).toEqual([1, 2, 3]);
  });

  it('starts a message when the listeners of the one before are done, also after an error', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const steps: string[] = [];
    guest.subscribe('ch', async ({ n }) => {
      steps.push(`start ${n}`);
      await new Promise((done) => setTimeout(done, 10));
      steps.push(`end ${n}`);
      if (n === 1) throw new Error('import failed');
    });
    for (const n of [1, 2]) await host.publish('ch', { n });
    deliverAll();
    await vi.waitFor(() => expect(steps).toHaveLength(4));
    expect(steps).toEqual(['start 1', 'end 1', 'start 2', 'end 2']);
  });

  it('does not let a slow channel hold up another one', async () => {
    const seen: string[] = [];
    let finish = () => {};
    guest.subscribe('slow', () => new Promise<void>((done) => (finish = done)));
    guest.subscribe('fast', (_msg, channel) => void seen.push(channel));
    await host.publish('slow', { n: 1 });
    await host.publish('fast', { n: 2 });
    deliverAll();
    await vi.waitFor(() => expect(seen).toEqual(['fast']));
    finish();
  });
});
