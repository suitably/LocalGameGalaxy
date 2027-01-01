import { describe, it, expect, vi, beforeEach } from 'vitest';
import { MqttMailboxService } from './MqttMailboxService';
import { decryptPayload, generateRoomKey } from './roomCrypto';
import { setRoomKey } from './roomKeys';
import { fakeBroker, isCiphertextOnly } from './testing/fakeMqttBroker';

vi.mock('mqtt', async () => (await import('./testing/fakeMqttBroker')).fakeMqttModule);

type Msg = { kind: 'state' | 'ping'; secret: string };
const TOPIC = 'lgg/e2e/ch1';

function device(key: string | null) {
  return new MqttMailboxService<Msg>({
    topicPrefix: 'lgg/e2e',
    keyFor: () => key,
    retain: (m) => m.kind === 'state',
  });
}

/** What an app from before ADR 0009, or anybody who knows the topic, can send. */
const plaintext = (secret: string) =>
  JSON.stringify({
    version: 1,
    channelId: 'ch1',
    senderClientId: 'somebody',
    timestamp: 1,
    payload: { kind: 'state', secret },
  });

describe('MqttMailboxService end-to-end encryption (ADR 0009)', () => {
  beforeEach(() => fakeBroker.reset());

  it('publishes only ciphertext for a keyed channel and retains only last state', async () => {
    const key = generateRoomKey();
    const host = device(key);
    await host.publish('ch1', { kind: 'state', secret: 'Alice-roster' });
    await host.publish('ch1', { kind: 'ping', secret: 'Bob-ping' });

    const [state, ping] = fakeBroker.on(TOPIC);
    expect(isCiphertextOnly(state, ['Alice-roster'])).toBe(true);
    expect(isCiphertextOnly(ping, ['Bob-ping'])).toBe(true);
    expect([state.retain, ping.retain]).toEqual([true, false]);
    // Inside the envelope: the usual (LZ-compressed) message.
    expect(await decryptPayload(state.payload, key)).toMatch(/^LZ:|Alice-roster/);
    host.disconnect();
  });

  it('delivers to devices with the key; others are told the room is locked', async () => {
    const key = generateRoomKey();
    const host = device(key);
    const guest = device(key);
    const stranger = device(null);
    const onGuest = vi.fn();
    const onStranger = vi.fn();
    const onLocked = vi.fn();
    guest.subscribe('ch1', onGuest);
    stranger.subscribe('ch1', onStranger);
    stranger.onLockedChannel(onLocked);

    await host.publish('ch1', { kind: 'state', secret: 's1' });
    fakeBroker.deliver(TOPIC, fakeBroker.on(TOPIC)[0].payload);

    await vi.waitFor(() => {
      expect(onGuest).toHaveBeenCalledWith(
        { kind: 'state', secret: 's1' },
        'ch1',
        expect.any(Number),
      );
      expect(onLocked).toHaveBeenCalledWith('ch1');
    });
    expect(onStranger).not.toHaveBeenCalled();
    [host, guest, stranger].forEach((d) => d.disconnect());
  });

  it('ignores plaintext and tampered messages in an encrypted room', async () => {
    const key = generateRoomKey();
    const guest = device(key);
    const listener = vi.fn();
    guest.subscribe('ch1', listener);

    fakeBroker.deliver(TOPIC, plaintext('injected'));
    const wrongKey = device(generateRoomKey());
    await wrongKey.publish('ch1', { kind: 'state', secret: 'forged' });
    fakeBroker.deliver(TOPIC, fakeBroker.on(TOPIC)[0].payload);
    // A genuine message afterwards: once it arrived, the two before it were handled too.
    const host = device(key);
    await host.publish('ch1', { kind: 'state', secret: 'genuine' });
    fakeBroker.deliver(TOPIC, fakeBroker.on(TOPIC)[1].payload);

    await vi.waitFor(() => expect(listener).toHaveBeenCalled());
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener.mock.calls[0][0]).toEqual({ kind: 'state', secret: 'genuine' });
    [guest, wrongKey, host].forEach((d) => d.disconnect());
  });

  it('sends and takes nothing without a key (#2520)', async () => {
    const keyless = device(null);
    const listener = vi.fn();
    const onLocked = vi.fn();
    const onSent = vi.fn();
    keyless.subscribe('ch1', listener);
    keyless.onLockedChannel(onLocked);
    keyless.onSent(onSent);

    await expect(keyless.publish('ch1', { kind: 'state', secret: 'mine' })).resolves.toBe(false);
    await expect(keyless.publish('ch1', { kind: 'ping', secret: 'mine' })).resolves.toBe(false);
    expect(fakeBroker.published).toEqual([]);
    expect(onSent).not.toHaveBeenCalled();

    fakeBroker.deliver(TOPIC, plaintext('injected'));
    // An encrypted message afterwards: once it was handled, the one before was too.
    const host = device(generateRoomKey());
    await host.publish('ch1', { kind: 'state', secret: 'genuine' });
    fakeBroker.deliver(TOPIC, fakeBroker.on(TOPIC)[0].payload);
    await vi.waitFor(() => expect(onLocked).toHaveBeenCalledTimes(1));
    expect(listener).not.toHaveBeenCalled();
    [keyless, host].forEach((d) => d.disconnect());
  });

  it('reads what the broker keeps once the running app gets the key', async () => {
    fakeBroker.live = true;
    fakeBroker.latencyMs = 0;
    const key = generateRoomKey();
    const host = device(key);
    await host.publish('ch1', { kind: 'state', secret: 'kept' });
    const guest = new MqttMailboxService<Msg>({
      topicPrefix: 'lgg/e2e',
      retain: (m) => m.kind === 'state',
    });
    const listener = vi.fn();
    const onLocked = vi.fn();
    guest.onLockedChannel(onLocked);
    guest.subscribe('ch1', listener);
    await vi.waitFor(() => expect(onLocked).toHaveBeenCalled());
    expect(listener).not.toHaveBeenCalled();

    setRoomKey('ch1', key, 'local'); // from the new link
    await vi.waitFor(() => expect(listener).toHaveBeenCalledTimes(1));
    expect(listener.mock.calls[0][0]).toEqual({ kind: 'state', secret: 'kept' });
    [host, guest].forEach((d) => d.disconnect());
    fakeBroker.live = false;
  });
});
