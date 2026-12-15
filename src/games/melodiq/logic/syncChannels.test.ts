import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { MultiChannelSyncCoordinator } from '../../../modules/sync';
import { QUEUE_SYNC, SETTINGS_SYNC } from './syncChannels';

/** Same-tab BroadcastChannel stand-in: delivers to every other open instance with the same name. */
class FakeBroadcastChannel {
  static instances: FakeBroadcastChannel[] = [];
  onmessage: ((event: MessageEvent) => void) | null = null;
  closed = false;
  name: string;

  constructor(name: string) {
    this.name = name;
    FakeBroadcastChannel.instances.push(this);
  }

  postMessage(data: unknown): void {
    for (const other of FakeBroadcastChannel.instances) {
      if (other !== this && other.name === this.name && !other.closed) {
        other.onmessage?.({ data } as MessageEvent);
      }
    }
  }

  close(): void {
    this.closed = true;
  }
}

/** A hand-held channel as the pre-migration code used it. */
const rawChannel = (name: string, onData: (data: unknown) => void): FakeBroadcastChannel => {
  const channel = new FakeBroadcastChannel(name);
  channel.onmessage = (event) => onData(event.data);
  return channel;
};

interface SettingsMessage {
  type: string;
  payload?: unknown;
}

const settingsSync = (onMessage: (message: SettingsMessage) => void) =>
  new MultiChannelSyncCoordinator<SettingsMessage>({
    ...SETTINGS_SYNC,
    selfEcho: false,
    onMessage,
  });

describe('Melodiq sync channels', () => {
  const original = globalThis.BroadcastChannel;

  beforeEach(() => {
    FakeBroadcastChannel.instances = [];
    globalThis.BroadcastChannel = FakeBroadcastChannel as unknown as typeof BroadcastChannel;
  });

  afterEach(() => {
    globalThis.BroadcastChannel = original;
  });

  it('names the channels melodiq_settings_sync and the legacy melodiq_queue_channel', () => {
    const settings = settingsSync(vi.fn());
    const queue = new MultiChannelSyncCoordinator({ ...QUEUE_SYNC, onMessage: vi.fn() });
    settings.start();
    queue.start();

    expect(FakeBroadcastChannel.instances.map((c) => c.name)).toEqual([
      'melodiq_settings_sync',
      'melodiq_queue_channel',
    ]);
  });

  it('exchanges unchanged { type, payload } messages with a hand-held channel', () => {
    const onMessage = vi.fn();
    const onRaw = vi.fn();
    const tab = settingsSync(onMessage);
    tab.start();
    const other = rawChannel('melodiq_settings_sync', onRaw);

    tab.publish({ type: 'SETTINGS_UPDATE', payload: { volume: 0.5 } });
    other.postMessage({ type: 'SETTINGS_UPDATE' });

    expect(onRaw).toHaveBeenCalledWith({ type: 'SETTINGS_UPDATE', payload: { volume: 0.5 } });
    expect(onMessage).toHaveBeenCalledWith({ type: 'SETTINGS_UPDATE' }, 'broadcast');
  });

  it('a tab never hears itself but hears the settings of another tab', () => {
    const first = vi.fn();
    const second = vi.fn();
    const firstTab = settingsSync(first);
    const secondTab = settingsSync(second);
    firstTab.start();
    secondTab.start();

    secondTab.publish({ type: 'SETTINGS_UPDATE', payload: { volume: 0.5 } });

    expect(second).not.toHaveBeenCalled();
    expect(first).toHaveBeenCalledWith(
      { type: 'SETTINGS_UPDATE', payload: { volume: 0.5 } },
      'broadcast',
    );
  });
});
