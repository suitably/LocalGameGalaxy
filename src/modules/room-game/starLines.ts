/**
 * A game's own lines over the room's star [ID: MOD-ROOM-GAME-STAR-LINES] (ADR-0014)
 *
 * Room messages use `getRoomTransport`. Melodiq has its own host-to-phone protocol (microphone
 * pitch, song requests, playback state), which goes between the host and one phone and must not be
 * relayed or kept. It travels over the same star connections as
 * `{ type: 'lines', app, line }`: the star's room transports ignore these messages, and the host
 * never forwards them to other phones.
 *
 * The star of a room comes, goes and changes (reload, host handover). Both functions follow it:
 * they call `serve` with the lines of each new connection and the function it returned when that
 * connection is gone.
 */
import { whileGuestLinked } from './guestLink';
import type { PeerClientLike, PeerHostLike } from './peerTransport';
import { followRoomStar } from './roomStar';

/** Host side, same shape as `HostLineLink` in `src/lib/webrtc/logic/lineLink.ts`. */
export interface StarHostLines {
  onLine(listener: (peerId: string, line: string) => void): () => void;
  onGone(listener: (peerId: string) => void): () => void;
  /** False if the connection refused the line. */
  sendLine(peerId: string, line: string): boolean;
  /** Bytes still waiting on the connection to this guest. */
  bufferedAmount(peerId: string): number;
  broadcastLine(line: string): void;
  deviceIdOf(peerId: string): string | undefined;
}

/** Guest side, same shape as `ClientLineLink` in `src/lib/webrtc/logic/lineLink.ts`. */
export interface StarGuestLines {
  onLine(listener: (line: string) => void): () => void;
  /** False if the connection refused the line. */
  sendLine(line: string): boolean;
}

const envelope = (app: string, line: string) => ({ type: 'lines', app, line });

/** The line in a data-channel message for `app`, or null for any other message. */
function lineOf(app: string, data: unknown): string | null {
  if (typeof data !== 'object' || data === null) return null;
  const { type, app: sender, line } = data as Record<string, unknown>;
  return type === 'lines' && sender === app && typeof line === 'string' ? line : null;
}

function hostLines(app: string, manager: PeerHostLike): StarHostLines {
  return {
    onLine: (listener) =>
      manager.on('message', (peerId, data) => {
        const line = lineOf(app, data);
        if (line !== null) listener(peerId, line);
      }),
    onGone: (listener) => manager.onPeerDisconnected?.(listener) ?? (() => undefined),
    sendLine: (peerId, line) => manager.sendToPeer(peerId, envelope(app, line)) !== false,
    bufferedAmount: (peerId) => manager.bufferedAmount?.(peerId) ?? 0,
    broadcastLine: (line) => manager.broadcast(envelope(app, line)),
    deviceIdOf: (peerId) =>
      manager.getConnectedPeers().find((peer) => peer.peerId === peerId)?.deviceId,
  };
}

function guestLines(app: string, link: PeerClientLike): StarGuestLines {
  return {
    onLine: (listener) =>
      link.onMessage((data) => {
        const line = lineOf(app, data);
        if (line !== null) listener(line);
      }),
    sendLine: (line) => link.send(envelope(app, line)) !== false,
  };
}

/** While this device hosts the room's star. */
export function followStarHostLines(
  roomId: string,
  app: string,
  serve: (lines: StarHostLines) => () => void,
): () => void {
  let stopServing: (() => void) | undefined;
  const stopFollowing = followRoomStar(roomId, (star) => {
    stopServing?.();
    stopServing = star?.role === 'host' ? serve(hostLines(app, star.manager)) : undefined;
  });
  return () => {
    stopFollowing();
    stopServing?.();
  };
}

/** While this guest's link to the host is open. */
export function followStarGuestLines(
  roomId: string,
  app: string,
  serve: (lines: StarGuestLines) => () => void,
): () => void {
  return whileGuestLinked(
    (follower) => followRoomStar(roomId, follower),
    (link) => serve(guestLines(app, link)),
  );
}
