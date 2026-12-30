import { describe, expect, it } from 'vitest';
import type { RemotePeerBase } from '../hostManagerTypes';
import {
  noHostPeers,
  takesPart,
  withoutPeer,
  withPeerConnected,
  withPeerCreated,
  withPeerToggled,
  withPeerUpdated,
  type HostPeers,
} from './hostPeers';

type State = HostPeers<RemotePeerBase>;

const peer = (peerId: string): RemotePeerBase => ({
  peer: { connected: true, bufferSize: 0, send: () => {}, destroy: () => {} },
  peerId,
  name: peerId,
});
const connect = (state: State, id: string) =>
  withPeerConnected(withPeerCreated(state, id, peer(id)), id, id);
const identify = (state: State, id: string, deviceId: string) =>
  withPeerUpdated(state, id, id, undefined, undefined, deviceId);
const active = (state: State) =>
  state.peers.filter((p) => takesPart(state, p)).map((p) => p.peerId);

describe('hostPeers', () => {
  it('counts a peer once its connection opened, not while it is opening', () => {
    const opening = withPeerCreated(noHostPeers(), 'a', peer('a'));
    expect(active(opening)).toEqual([]);
    expect(withPeerToggled(opening, 'a')).toBe(opening);
    expect(active(withPeerConnected(opening, 'a', 'A'))).toEqual(['a']);
    // Identified over the tracker channel before the data channel opened
    expect(active(identify(opening, 'a', 'dev'))).toEqual(['a']);
  });

  it('keeps nothing of a peer that is gone', () => {
    const gone = withoutPeer(withPeerToggled(connect(noHostPeers(), 'a'), 'a'), 'a');
    expect(gone).toEqual(noHostPeers());
    expect(withPeerConnected(gone, 'a', 'late')).toEqual(noHostPeers());
    expect(withPeerToggled(gone, 'a')).toBe(gone);
  });

  it('switches a peer off and on, also across a repeated identify', () => {
    const on = identify(connect(noHostPeers(), 'a'), 'a', 'dev');
    const off = identify(withPeerToggled(on, 'a'), 'a', 'dev');
    expect(active(off)).toEqual([]);
    expect(active(withPeerToggled(off, 'a'))).toEqual(['a']);
  });

  it('keeps a device off after a reconnect, also when switched off before it named itself', () => {
    let state = withPeerToggled(connect(noHostPeers(), 'a'), 'a');
    state = identify(state, 'a', 'dev');
    expect(active(state)).toEqual([]);
    state = identify(connect(withoutPeer(state, 'a'), 'b'), 'b', 'dev');
    expect(active(state)).toEqual([]);
    expect(state.offKeys).toEqual(['dev']);
  });
});
