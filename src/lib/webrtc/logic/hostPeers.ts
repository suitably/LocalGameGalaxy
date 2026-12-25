import type { RemotePeerBase } from '../hostManagerTypes';
import { applyPeerConnected, applyPeerCreated, applyPeerUpdated } from '../peerListUpdates';

/**
 * The peers of a running host and which of them take part [ID: LOGIC-WEBRTC-HOST-PEERS]
 *
 * A peer takes part once its connection is open, unless it was switched off. Lives in memory only:
 * a peer id is random per connection, so after a reload none of them names a peer again (#1458).
 */
export interface HostPeers<T extends RemotePeerBase> {
  peers: T[];
  /** Peer ids whose connection opened or that identified themselves; only ids in `peers`. */
  openIds: readonly string[];
  /** Switched off: device ids, so a phone stays off when it reconnects; peer ids without one. */
  offKeys: readonly string[];
}

/** What a phone's connect or identify event carries, in the order of the manager's callbacks. */
type PeerEvent = [
  peerId: string,
  name: string,
  hue?: number,
  connectionId?: string,
  deviceId?: string,
];

export function noHostPeers<T extends RemotePeerBase>(): HostPeers<T> {
  return { peers: [], openIds: [], offKeys: [] };
}

const offKeyOf = (peer: RemotePeerBase) => peer.deviceId ?? peer.peerId;

/** Marks a known peer as open; one switched off before it named its device is now off by device. */
function opened<T extends RemotePeerBase>(state: HostPeers<T>, peers: T[], peerId: string) {
  const peer = peers.find((p) => p.peerId === peerId);
  if (!peer) return { ...state, peers };
  const { openIds, offKeys } = state;
  return {
    peers,
    openIds: openIds.includes(peerId) ? openIds : [...openIds, peerId],
    offKeys: offKeys.includes(peerId)
      ? [...offKeys.filter((key) => key !== peerId), offKeyOf(peer)]
      : offKeys,
  };
}

export function withPeerCreated<T extends RemotePeerBase>(
  state: HostPeers<T>,
  peerId: string,
  peer: T,
): HostPeers<T> {
  return { ...state, peers: applyPeerCreated(state.peers, peerId, peer) };
}

export function withPeerConnected<T extends RemotePeerBase>(
  state: HostPeers<T>,
  ...event: PeerEvent
): HostPeers<T> {
  return opened(state, applyPeerConnected(state.peers, ...event), event[0]);
}

export function withPeerUpdated<T extends RemotePeerBase>(
  state: HostPeers<T>,
  ...event: PeerEvent
): HostPeers<T> {
  return opened(state, applyPeerUpdated(state.peers, ...event), event[0]);
}

export function withoutPeer<T extends RemotePeerBase>(
  state: HostPeers<T>,
  peerId: string,
): HostPeers<T> {
  return {
    peers: state.peers.filter((p) => p.peerId !== peerId),
    openIds: state.openIds.filter((id) => id !== peerId),
    offKeys: state.offKeys.filter((key) => key !== peerId),
  };
}

/** Switches a connected peer off or on again; any other id changes nothing. */
export function withPeerToggled<T extends RemotePeerBase>(
  state: HostPeers<T>,
  peerId: string,
): HostPeers<T> {
  const peer = state.peers.find((p) => p.peerId === peerId);
  if (!peer || !state.openIds.includes(peerId)) return state;
  const key = offKeyOf(peer);
  const offKeys = state.offKeys.includes(key)
    ? state.offKeys.filter((k) => k !== key)
    : [...state.offKeys, key];
  return { ...state, offKeys };
}

/** True for a peer that is connected and not switched off. */
export function takesPart<T extends RemotePeerBase>(
  { openIds, offKeys }: HostPeers<T>,
  peer: T,
): boolean {
  return openIds.includes(peer.peerId) && !offKeys.includes(offKeyOf(peer));
}
