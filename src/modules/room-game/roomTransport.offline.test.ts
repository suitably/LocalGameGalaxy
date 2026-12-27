import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { decompressText } from '../sync/mailboxEnvelope';
import { fakeBroker } from '../sync/testing/fakeMqttBroker';
import { createBroadcastMqttTransport } from './roomTransport';

vi.mock('mqtt', async () => (await import('../sync/testing/fakeMqttBroker')).fakeMqttModule);

const CHANNEL = 'durak_offline-room';
const sentKinds = () =>
  fakeBroker.on(`lgg/room/${CHANNEL}`).map(({ payload }) => {
    const json = decompressText(payload);
    const { kind, rev } = (JSON.parse(json) as { payload: { kind: string; rev?: number } }).payload;
    return rev === undefined ? kind : `${kind} ${rev}`;
  });

describe('room games without internet (#1304)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    fakeBroker.reset();
  });
  afterEach(() => vi.useRealTimers());

  it('sends the last views and the last copy for the standby device, and no old move', async () => {
    const transport = createBroadcastMqttTransport();
    transport.subscribe(CHANNEL, () => undefined);
    fakeBroker.setOnline(false);
    for (let rev = 1; rev <= 20; rev++) {
      transport.publish(CHANNEL, { kind: 'mirror', from: 'host', to: 'ben', rev });
      transport.publish(CHANNEL, { kind: 'views', from: 'host', rev });
      transport.publish(CHANNEL, { kind: 'action', from: 'host' });
    }
    await vi.advanceTimersByTimeAsync(60_000);
    fakeBroker.setOnline(true);
    expect(sentKinds()).toEqual(['mirror 20', 'views 20']);
  });
});
