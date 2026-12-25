import type SimplePeer from 'simple-peer';
import type { TrackerPeer } from '../trackerTypes';
import type { WireMessage } from '../trackerProtocol';
import { isHeartbeatMessage } from '../heartbeat';
import type { WrappedSignal } from './wireMessages';

/**
 * Decisions on received messages, kept apart from the `simple-peer` / tracker objects so they
 * can be tested without a network. Both `WebRTCHostManager` and `useWebRTCClient` call these.
 */

/** Key under which a tracker peer is tracked; falls back to a random string when it has no id. */
export function trackerPeerKey(peer: Pick<TrackerPeer, 'id' | '_id' | 'channelName'>): string {
  return peer.id || peer._id || peer.channelName || Math.random().toString(36);
}

/** The ids a phone creates (`clientCandidatePeer.ts`) are about 20 base-36 characters. */
const CONNECTION_ID = /^[\w-]{1,64}$/;

/** The field is parsed JSON from anyone who knows the party code, so its type is only a claim. */
const isConnectionId = (value: unknown): value is string =>
  typeof value === 'string' && CONNECTION_ID.test(value);

/**
 * `{connectionId, signal}` envelope of a negotiation message, or `null` for any other message and
 * for a connection id of the wrong type or format (the host sends it on to every phone).
 */
export function asWrappedSignal(msg: WireMessage): WrappedSignal | null {
  const { connectionId, signal } = msg;
  return isConnectionId(connectionId) && signal ? { connectionId, signal } : null;
}

/** True for a phone's `identify` on the tracker channel (it names its connection). */
export const isTrackerIdentify = (msg: WireMessage): boolean =>
  msg.type === 'identify' && isConnectionId(msg.connectionId);

/** The host starts a fresh data peer when an offer arrives for a connection it is not serving. */
export const startsNewConnection = (
  signal: SimplePeer.SignalData,
  connectionId: string,
  currentConnectionId: string | undefined,
): boolean => signal.type === 'offer' && connectionId !== currentConnectionId;

/** The host never feeds a phone's `answer` into its own (non-initiating) data peer. */
export const isForwardableSignal = (signal: SimplePeer.SignalData): boolean =>
  signal.type !== 'answer';

/** What the host does with a message from a phone on the data channel. */
export type HostDataMessage =
  | { kind: 'pong'; t: number }
  /** A ping, or a pong without a numeric send time: kept from the games, no RTT sample. */
  | { kind: 'heartbeat' }
  | { kind: 'identify'; msg: WireMessage }
  | { kind: 'app'; msg: WireMessage };

export function classifyHostDataMessage(msg: WireMessage): HostDataMessage {
  if (isHeartbeatMessage(msg)) {
    // `isHeartbeatMessage` checks only `type`; `t` comes from the phone unchecked
    return msg.type === 'pong' && typeof msg.t === 'number'
      ? { kind: 'pong', t: msg.t }
      : { kind: 'heartbeat' };
  }
  return msg.type === 'identify' ? { kind: 'identify', msg } : { kind: 'app', msg };
}

/** What a phone does with a message from the host (tracker or data channel). */
export type ClientInboundMessage =
  | { kind: 'signal'; signal: SimplePeer.SignalData }
  | { kind: 'ping'; t: number }
  | { kind: 'pong' }
  | { kind: 'app'; msg: WireMessage };

export function classifyClientMessage(
  msg: WireMessage,
  connectionId: string,
): ClientInboundMessage {
  if (msg.connectionId === connectionId && msg.signal) {
    return { kind: 'signal', signal: msg.signal };
  }
  if (msg.type === 'ping' && typeof msg.t === 'number') return { kind: 'ping', t: msg.t };
  if (msg.type === 'pong') return { kind: 'pong' };
  return { kind: 'app', msg };
}

/** True for a `host_hello` of the phone's own party. */
export const isHostHelloFor = (msg: WireMessage, partyId: string | null): boolean =>
  msg.type === 'host_hello' && msg.partyId === partyId && msg.movedTo === undefined;

const PARTY_CODE = /^[A-Z0-9_-]{1,64}$/;

/** The code the host of the phone's party moved to (`host_hello` with `movedTo`), else `null`. */
export function movedHostOf(msg: WireMessage, partyId: string | null): string | null {
  if (msg.type !== 'host_hello' || msg.partyId !== partyId) return null;
  const { movedTo } = msg;
  return typeof movedTo === 'string' && PARTY_CODE.test(movedTo) && movedTo !== partyId
    ? movedTo
    : null;
}
