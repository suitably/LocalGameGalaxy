import { describe, it, expect, vi } from 'vitest';
import { applyPeerIdentity } from './peerIdentity';
import type { RemotePeerBase } from '../hostManagerTypes';

const makePeer = (peerId: string, extra: Partial<RemotePeerBase> = {}) =>
  ({
    peer: { destroy: vi.fn() },
    peerId,
    connectionId: `conn-${peerId}`,
    name: `Phone ${peerId}`,
    ...extra,
  }) as unknown as RemotePeerBase;

describe('applyPeerIdentity', () => {
  it('stores the identity and notifies onPeerUpdated', () => {
    const peer = makePeer('a');
    const onPeerUpdated = vi.fn();
    applyPeerIdentity(
      new Map([['a', peer]]),
      peer,
      { name: 'Ann', hue: 40, deviceId: 'd1' },
      'WebRTC',
      { onPeerUpdated },
    );
    expect(peer).toMatchObject({ name: 'Ann', hue: 40, deviceId: 'd1' });
    expect(onPeerUpdated).toHaveBeenCalledWith('a', 'Ann', 40, 'conn-a', 'd1');
  });

  it('keeps the old name when the identity has none', () => {
    const peer = makePeer('a');
    applyPeerIdentity(new Map([['a', peer]]), peer, { hue: 1 }, 'tracker');
    expect(peer.name).toBe('Phone a');
  });

  it('destroys and removes earlier peers of the same device', () => {
    const old = makePeer('old', { deviceId: 'd1' });
    const fresh = makePeer('new');
    const other = makePeer('other', { deviceId: 'd2' });
    const peers = new Map([
      ['old', old],
      ['new', fresh],
      ['other', other],
    ]);
    const onPeerRemoved = vi.fn();
    expect(
      applyPeerIdentity(peers, fresh, { name: 'Ann', deviceId: 'd1' }, 'WebRTC', { onPeerRemoved }),
    ).toEqual(['old']);
    expect([...peers.keys()]).toEqual(['new', 'other']);
    expect(old.peer.destroy).toHaveBeenCalled();
    expect(other.peer.destroy).not.toHaveBeenCalled();
    expect(onPeerRemoved).toHaveBeenCalledWith('old', old);
  });
});
