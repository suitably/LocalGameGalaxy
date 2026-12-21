import { describe, expect, it, vi } from 'vitest';
import { startPartyHostHandover } from './partyHostHandover';
import { universalPartyManager } from './universalPartyManager';

vi.mock('mqtt', async () => (await import('../../sync/testing/fakeMqttBroker')).fakeMqttModule);

const access = vi.hoisted(() => ({
  current: null as null | {
    join: { addresses: string[]; port: number; certHash: string };
    controlUrl: string;
  },
}));
vi.mock('../../../lib/companion/roomListenerApi', () => ({
  fetchRoomListener: () => Promise.resolve(access.current),
}));

describe('startPartyHostHandover', () => {
  it('announces this device as a standby host once its server has a listener', async () => {
    const setHostJoin = vi.spyOn(universalPartyManager, 'setHostJoin');
    const onPartyUpdate = vi.spyOn(universalPartyManager, 'onPartyUpdate');

    // No listener yet: nothing to announce, and the watcher starts once.
    startPartyHostHandover(1_000);
    await vi.waitFor(() => expect(setHostJoin).toHaveBeenLastCalledWith(null));
    expect(onPartyUpdate).toHaveBeenCalledTimes(1);

    // Asked again only after a minute.
    access.current = {
      join: { addresses: ['192.168.1.20'], port: 47800, certHash: 'A'.repeat(43) },
      controlUrl: 'ws://127.0.0.1:47801/host?token=0123456789abcdef',
    };
    startPartyHostHandover(30_000);
    await Promise.resolve();
    expect(setHostJoin).toHaveBeenCalledTimes(1);

    startPartyHostHandover(62_000);
    await vi.waitFor(() =>
      expect(setHostJoin).toHaveBeenLastCalledWith(`192.168.1.20:47800:${'A'.repeat(43)}`),
    );
    expect(onPartyUpdate).toHaveBeenCalledTimes(1);

    // Announced: later pages do not ask the server again.
    startPartyHostHandover(500_000);
    await Promise.resolve();
    expect(setHostJoin).toHaveBeenCalledTimes(2);
  });
});
