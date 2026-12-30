import { beforeEach, describe, it, expect, vi } from 'vitest';
import { applyPeerIdentity } from './peerIdentity';
import { storage, STORAGE_KEYS } from '../../storage';
import type { RemotePeerBase, WebRTCHostManagerCallbacks } from '../hostManagerTypes';
import type { WireMessage } from '../trackerProtocol';

const makePeer = (peerId: string, extra: Partial<RemotePeerBase> = {}) =>
  ({
    peer: { destroy: vi.fn() },
    peerId,
    connectionId: `conn-${peerId}`,
    name: `Phone ${peerId}`,
    ...extra,
  }) as unknown as RemotePeerBase;

const PARTY = 'P';
beforeEach(() => storage.remove(STORAGE_KEYS.WEBRTC_KNOWN_DEVICES));

/** The host's view of `peers`. */
const hostOf = (
  peers: RemotePeerBase[],
  callbacks?: WebRTCHostManagerCallbacks<RemotePeerBase>,
) => ({ peers: new Map(peers.map((p) => [p.peerId, p])), partyId: PARTY, callbacks });

describe('applyPeerIdentity', () => {
  it('stores the identity and notifies onPeerUpdated', () => {
    const peer = makePeer('a');
    const onPeerUpdated = vi.fn();
    const claim = { name: 'Ann', hue: 40, deviceId: 'd1' };
    applyPeerIdentity(hostOf([peer], { onPeerUpdated }), peer, claim, 'WebRTC');
    expect(peer).toMatchObject({ name: 'Ann', hue: 40, deviceId: 'd1' });
    expect(onPeerUpdated).toHaveBeenCalledWith('a', 'Ann', 40, 'conn-a', 'd1');
  });

  it('keeps the old name when the identity has none', () => {
    const peer = makePeer('a');
    applyPeerIdentity(hostOf([peer]), peer, { hue: 1 }, 'tracker');
    expect(peer.name).toBe('Phone a');
  });

  it('stores nothing of a malformed identity', () => {
    const peer = makePeer('a');
    const onPeerUpdated = vi.fn();
    const malformed: unknown = { type: 'identify', name: { a: 1 }, hue: 'x', deviceId: [1] };
    applyPeerIdentity(hostOf([peer], { onPeerUpdated }), peer, malformed as WireMessage, 'WebRTC');
    expect(peer).toMatchObject({ name: 'Phone a', hue: undefined, deviceId: undefined });
    expect(onPeerUpdated).toHaveBeenCalledWith('a', 'Phone a', undefined, 'conn-a', undefined);
  });

  it('destroys and removes earlier peers of the same device', () => {
    const old = makePeer('old', { deviceId: 'd1' });
    const fresh = makePeer('new');
    const other = makePeer('other', { deviceId: 'd2' });
    const onPeerRemoved = vi.fn();
    const host = hostOf([old, fresh, other], { onPeerRemoved });
    const claim = { name: 'Ann', deviceId: 'd1' };
    expect(applyPeerIdentity(host, fresh, claim, 'WebRTC')).toEqual(['old']);
    expect([...host.peers.keys()]).toEqual(['new', 'other']);
    expect(old.peer.destroy).toHaveBeenCalled();
    expect(other.peer.destroy).not.toHaveBeenCalled();
    expect(onPeerRemoved).toHaveBeenCalledWith('old', old);
  });

  it('a refused device id drops nobody and leaves the peer under its peer id (#2190)', () => {
    const [admin, guest] = [makePeer('admin'), makePeer('guest')];
    const onNewDevice = vi.fn();
    const host = hostOf([admin, guest], { onNewDevice });
    const claimWith = (digit: string) => ({ deviceId: 'd1', secret: digit.repeat(32) });
    applyPeerIdentity(host, admin, claimWith('1'), 'WebRTC');
    expect(onNewDevice.mock.calls).toEqual([['d1']]);

    const claim = { name: 'Eve', ...claimWith('2') };
    expect(applyPeerIdentity(host, guest, claim, 'WebRTC')).toEqual([]);
    expect(guest).toMatchObject({ name: 'Eve', deviceId: undefined });
    expect(admin.peer.destroy).not.toHaveBeenCalled();
    expect(admin).not.toHaveProperty('secret');
    expect(onNewDevice).toHaveBeenCalledTimes(1);
  });

  it("does not let a phone take another one's peer id as its device id", () => {
    const [a, b] = [makePeer('a'), makePeer('b')];
    applyPeerIdentity(hostOf([a, b]), b, { deviceId: 'a' }, 'WebRTC');
    expect(b.deviceId).toBeUndefined();
  });
});
