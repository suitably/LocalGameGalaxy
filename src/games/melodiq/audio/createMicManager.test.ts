import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { getRoleForDevice } from '../logic/clientRoles';
import { clientRolesStore } from '../logic/clientRolesStore';
import { phoneApiRequest } from '../logic/phoneApiPolicy';
import { createMicManager } from './createMicManager';
import type { WebRTCMicManager } from './WebRTCMicManager';

const ADMIN_SECRET = 'a'.repeat(32);
const GUEST_SECRET = 'b'.repeat(32);

/** Phones that reach the host over a connection which knows no device ids, as the tracker's. */
function openLink(manager: WebRTCMicManager) {
  let send = (_phone: string, _line: string) => {};
  manager.serveLink({
    onLine: (listener) => {
      send = listener;
      return () => {};
    },
    onGone: () => () => {},
    sendLine: () => true,
    bufferedAmount: () => 0,
    broadcastLine: () => {},
    deviceIdOf: () => undefined,
  });
  return (phone: string, name: string, deviceId: string, secret?: string) =>
    send(phone, JSON.stringify({ type: 'identify', name, deviceId, secret, connectionId: 'link' }));
}

describe("a phone cannot take over another one's role (#2190)", () => {
  let manager: WebRTCMicManager;
  let identify: ReturnType<typeof openLink>;

  const peerNamed = (name: string) => manager.getConnectedPeers().find((p) => p.name === name);
  const roleOf = (name: string) => {
    const peer = peerNamed(name);
    return getRoleForDevice(peer?.deviceId ?? peer?.peerId);
  };
  const deleteSongAs = (name: string) =>
    phoneApiRequest(roleOf(name), '/api/songs/s1', { method: 'DELETE' });

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    storage.remove(STORAGE_KEYS.WEBRTC_KNOWN_DEVICES);
    clientRolesStore.replace({});
    manager = createMicManager('party', []);
    identify = openLink(manager);
  });
  afterEach(() => {
    manager.stop();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it.each([GUEST_SECRET, undefined])('naming its device id is not enough (secret %s)', (secret) => {
    identify('phone-1', 'Ann', 'dev-ann', ADMIN_SECRET);
    clientRolesStore.setRole('dev-ann', 'admin');
    identify('phone-2', 'Eve', 'dev-eve', GUEST_SECRET);
    expect(deleteSongAs('Eve')).toBeNull();

    identify('phone-2', 'Eve', 'dev-ann', secret);

    expect(deleteSongAs('Eve')).toBeNull();
    expect(peerNamed('Ann')?.deviceId).toBe('dev-ann');
    expect(deleteSongAs('Ann')).not.toBeNull();
  });

  it('a phone that reloads replaces its old connection and keeps its role', () => {
    identify('phone-1', 'Ann', 'dev-ann', ADMIN_SECRET);
    clientRolesStore.setRole('dev-ann', 'admin');
    identify('phone-1b', 'Ann', 'dev-ann', ADMIN_SECRET);
    expect(manager.getConnectedPeers()).toHaveLength(1);
    expect(roleOf('Ann')).toBe('admin');
  });

  it('a role stored before phones proved their id counts for nobody', () => {
    clientRolesStore.setRole('dev-ann', 'admin');
    identify('phone-2', 'Eve', 'dev-ann', GUEST_SECRET);
    expect(roleOf('Eve')).toBe('guest');
  });

  it('an app without a secret keeps its device id, as a guest until the host gives a role', () => {
    clientRolesStore.setRole('dev-old', 'admin');
    identify('phone-1', 'Old', 'dev-old');
    expect(peerNamed('Old')?.deviceId).toBe('dev-old');
    expect(roleOf('Old')).toBe('guest');

    clientRolesStore.setRole('dev-old', 'queue_manager');
    identify('phone-1', 'Older', 'dev-old'); // it only changed its name
    expect(roleOf('Older')).toBe('queue_manager');
    identify('phone-2', 'Eve', 'dev-old');
    expect(roleOf('Eve')).toBe('guest');
  });
});
