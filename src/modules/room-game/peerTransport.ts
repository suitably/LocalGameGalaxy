/**
 * `RoomTransport` over a WebRTC star [ID: MOD-ROOM-GAME-PEER-TRANSPORT]
 *
 * One host (e.g. `WebRTCHostManager`) and its phones (e.g. `useWebRTCClient`). Room messages
 * travel on the data channel as `{ type: 'room', channel, msg }`; every other data-channel
 * message is ignored. Host publishes go to every phone (or only to the phone named in `to`);
 * phone publishes go to the host only. On the host, an incoming message's `from` and `by` (the
 * sender of marker and help events) are overwritten with the sender's `deviceId ?? peerId`, so a
 * phone cannot act as someone else. Both sides also deliver their own publishes locally (room
 * semantics).
 *
 * Two host options make the star behave like the MQTT room it can replace (ADR-0014): `relay`
 * forwards a phone's publish to the other phones, and a manager with `onPeerConnected` gets the
 * last state message of every channel sent to each phone that connects (late joiners, reconnects),
 * as the broker's retained message did.
 */
import { isStateMessage, targetOf, type RoomTransport } from './roomMessages';
import { isRecord } from '../../lib/utils/isRecord';

/** What the host transport needs from a WebRTC host manager. */
export interface PeerHostLike {
  on(event: 'message', listener: (peerId: string, data: unknown) => void): () => void;
  /** `false`: the message was refused (too large for the link). Same for `broadcast`. */
  sendToPeer(peerId: string, data: unknown): unknown;
  /** Optional: bytes sent to the peer that still wait on this device; null when it is gone. */
  bufferedAmount?(peerId: string): number | null;
  broadcast(data: unknown): unknown;
  getConnectedPeers(): { peerId: string; deviceId?: string }[];
  /** Optional: called when a phone's channel opens. Enables the late-joiner state. */
  onPeerConnected?(listener: (peerId: string) => void): () => void;
  /** Optional: called when a phone's channel is gone. */
  onPeerDisconnected?(listener: (peerId: string) => void): () => void;
  /**
   * Optional: called once per outage when this device reaches its phones again, whose own links
   * stayed open. For managers whose phones hang on something in between (the room listener).
   */
  onBack?(listener: () => void): () => void;
}

export interface HostPeerTransportOptions {
  /** The host's own player id: a message addressed to it stays off the wire. */
  selfId?: string;
  /** Forward a phone's publish to the other phones (or to the one named in `to`). */
  relay?: boolean;
  /** False: a host publish is not delivered to the host's own subscribers (default true). */
  localEcho?: boolean;
  /** Called for every room message from a phone, after stamping (bridge to another transport). */
  onIncoming?: (channel: string, msg: unknown) => void;
  /** Called for every send to phones; `ok` false when the link refused the message. */
  onSendResult?: (channel: string, ok: boolean) => void;
  /** Which broadcasts a phone that connects later gets (last one per channel); default states. */
  retain?: (channel: string, msg: unknown) => boolean;
}

/** What the phone transport needs from a WebRTC client link to the host. */
export interface PeerClientLike {
  /** `false`: the message was refused (too large for the link). */
  send(data: unknown): unknown;
  /** Registers a listener for every data-channel message from the host; returns unsubscribe. */
  onMessage(listener: (data: unknown) => void): () => void;
}

export type DisposableRoomTransport = RoomTransport & { dispose(): void };

export interface RoomEnvelope {
  type: 'room';
  channel: string;
  msg: unknown;
}

/** The room envelope in a data-channel message, or `null` for any other message. */
export function parseRoomEnvelope(data: unknown): RoomEnvelope | null {
  if (!isRecord(data) || data.type !== 'room' || typeof data.channel !== 'string') return null;
  return { type: 'room', channel: data.channel, msg: data.msg };
}

/** The fields that name a message's sender: `from`, and `by` in marker and help events. */
const SENDER_FIELDS = ['from', 'by'] as const;

/** `msg` with every sender field it carries replaced by `sender`; otherwise unchanged. */
export function stampSender(msg: unknown, sender: string): unknown {
  if (!isRecord(msg)) return msg;
  const present = SENDER_FIELDS.filter((field) => field in msg);
  if (present.length === 0) return msg;
  return { ...msg, ...Object.fromEntries(present.map((field) => [field, sender])) };
}

/** Local subscribers per channel, shared by both factories. */
function createLocalHub() {
  const subs = new Map<string, Set<(msg: unknown) => void>>();
  return {
    deliver(channel: string, msg: unknown) {
      for (const fn of [...(subs.get(channel) ?? [])]) fn(msg);
    },
    subscribe(channel: string, fn: (msg: unknown) => void) {
      const set = subs.get(channel) ?? new Set();
      set.add(fn);
      subs.set(channel, set);
      return () => {
        set.delete(fn);
      };
    },
    clear() {
      subs.clear();
    },
  };
}

const peerAddress = (peer: { peerId: string; deviceId?: string }) => peer.deviceId ?? peer.peerId;

/**
 * Host side. `selfId` (the host's own player id) keeps a message addressed to the host itself
 * off the wire; it is still delivered locally like every host publish.
 */
export function createHostPeerTransport(
  manager: PeerHostLike,
  opts: HostPeerTransportOptions = {},
): DisposableRoomTransport {
  const hub = createLocalHub();
  /** Last state broadcast per channel, for phones that connect later. */
  const lastState = new Map<string, RoomEnvelope>();

  const report = (envelope: RoomEnvelope, result: unknown) =>
    opts.onSendResult?.(envelope.channel, result !== false);
  const sendTo = (peerId: string, envelope: RoomEnvelope) =>
    report(envelope, manager.sendToPeer(peerId, envelope));

  /** Sends to every phone, or only to the one addressed; never back to `exceptPeerId`. */
  const sendOut = (envelope: RoomEnvelope, exceptPeerId?: string) => {
    const to = targetOf(envelope.msg);
    if (to === opts.selfId && to !== undefined) return;
    if (to === undefined && exceptPeerId === undefined) {
      report(envelope, manager.broadcast(envelope));
      return;
    }
    for (const peer of manager.getConnectedPeers()) {
      if (peer.peerId === exceptPeerId) continue;
      if (to === undefined || peerAddress(peer) === to) sendTo(peer.peerId, envelope);
    }
  };

  const stopListening = manager.on('message', (peerId, data) => {
    const envelope = parseRoomEnvelope(data);
    if (!envelope) return;
    const peer = manager.getConnectedPeers().find((p) => p.peerId === peerId);
    const msg = stampSender(envelope.msg, peer ? peerAddress(peer) : peerId);
    if (opts.relay) sendOut({ type: 'room', channel: envelope.channel, msg }, peerId);
    opts.onIncoming?.(envelope.channel, msg);
    hub.deliver(envelope.channel, msg);
  });
  const stopWelcoming = manager.onPeerConnected?.((peerId) => {
    for (const envelope of lastState.values()) sendTo(peerId, envelope);
  });

  return {
    publish(channel, msg) {
      const envelope: RoomEnvelope = { type: 'room', channel, msg };
      const keep = opts.retain ? opts.retain(channel, msg) : isStateMessage(msg);
      if (keep && targetOf(msg) === undefined) lastState.set(channel, envelope);
      sendOut(envelope);
      if (opts.localEcho !== false) hub.deliver(channel, msg);
    },
    subscribe: hub.subscribe,
    dispose() {
      stopListening();
      stopWelcoming?.();
      lastState.clear();
      hub.clear();
    },
  };
}

/** Phone side. `selfId` is the phone's device id; events addressed to others are dropped. */
export function createClientPeerTransport(
  link: PeerClientLike,
  opts: {
    selfId: string;
    localEcho?: boolean;
    onSendResult?: (channel: string, ok: boolean) => void;
  },
): DisposableRoomTransport {
  const hub = createLocalHub();
  const stopListening = link.onMessage((data) => {
    const envelope = parseRoomEnvelope(data);
    if (!envelope) return;
    const to = targetOf(envelope.msg);
    if (to !== undefined && to !== opts.selfId) return;
    hub.deliver(envelope.channel, envelope.msg);
  });

  return {
    publish(channel, msg) {
      const result = link.send({ type: 'room', channel, msg } satisfies RoomEnvelope);
      opts.onSendResult?.(channel, result !== false);
      if (opts.localEcho !== false) hub.deliver(channel, msg);
    },
    subscribe: hub.subscribe,
    dispose() {
      stopListening();
      hub.clear();
    },
  };
}
