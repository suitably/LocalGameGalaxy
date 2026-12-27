// @vitest-environment happy-dom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { notifyCompanionSettingsChanged } from '../../../lib/companion/companionSettingsEvents';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import type { WebRTCMicManager } from '../audio/WebRTCMicManager';
import { useHelperConfigBroadcast } from '../hooks/useHostRoomServices';
import { HostRoomBridge } from './HostRoomBridge';

// The host's token stays on the host (#1735): both messages about the helper are checked as sent.
const net = vi.hoisted(() => {
  const listeners = new Set<(peerId: string, data: unknown) => void>();
  const sent: unknown[] = [];
  const manager = {
    on: (_type: string, listener: (peerId: string, data: unknown) => void) =>
      listeners.add(listener),
    off: (_type: string, listener: (peerId: string, data: unknown) => void) =>
      listeners.delete(listener),
    sendToPeer: (_peerId: string, data: unknown) => sent.push(data),
    broadcast: (data: unknown) => sent.push(data),
  };
  return { listeners, sent, manager };
});
vi.mock('../audio/webRTCContextCore', () => ({ useWebRTC: () => ({ manager: net.manager }) }));
vi.mock('../hooks/useHostQueueRoom', () => ({ useHostQueueRoom: () => {} }));
vi.mock('../hooks/useStarPhones', () => ({ useStarPhones: () => {} }));
vi.mock('../hooks/useHostRoom', () => ({ useRoomInRoute: () => {} }));
vi.mock('./QueueCarryOffer', () => ({ QueueCarryOffer: () => null }));
vi.mock('../hooks/useHostRoomServices', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useHostRoomServices: () => {},
}));

const Host = () => {
  useHelperConfigBroadcast(net.manager as unknown as WebRTCMicManager, false);
  return <HostRoomBridge />;
};

let root: Root;
beforeEach(() => {
  storage.set(STORAGE_KEYS.HELPER_URL, 'http://server.example:3000');
  storage.set(STORAGE_KEYS.HELPER_TOKEN, 'host-secret');
  root = createRoot(document.createElement('div'));
  act(() => root.render(<Host />));
});
afterEach(() => {
  act(() => root.unmount());
  net.sent.length = 0;
  storage.remove(STORAGE_KEYS.HELPER_URL);
  storage.remove(STORAGE_KEYS.HELPER_TOKEN);
});

describe('the helper address for phones', () => {
  it('answers a phone with the URL only', () => {
    net.sent.length = 0;
    net.listeners.forEach((listener) => listener('phone', { type: 'helper_config.get' }));
    expect(net.sent).toEqual([{ type: 'helper_config', url: 'http://server.example:3000' }]);
  });

  it('broadcasts a changed URL without the token, and nothing for a changed token', () => {
    net.sent.length = 0;
    storage.set(STORAGE_KEYS.HELPER_TOKEN, 'other-secret');
    act(() => notifyCompanionSettingsChanged());
    expect(net.sent).toEqual([]);
    storage.set(STORAGE_KEYS.HELPER_URL, 'http://new.example:3000');
    act(() => notifyCompanionSettingsChanged());
    expect(net.sent).toEqual([{ type: 'helper_config', url: 'http://new.example:3000' }]);
  });
});
