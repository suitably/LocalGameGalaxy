/**
 * Several WebRTC host managers as one [ID: MOD-ROOM-GAME-COMBINED-HOST]
 *
 * A party host can reach guests in more than one way at once: by QR handshake from its browser
 * (`QrHostLink`, ADR-0014 path B) and through the host app's listener (path A). The room has one
 * star, so its host transport gets this object: it fans out to every manager added to it and
 * prefixes each manager's peer ids, so they stay unique.
 */
import type { PeerHostLike } from './peerTransport';

type MessageListener = (peerId: string, data: unknown) => void;
type PeerListener = (peerId: string) => void;

export interface CombinedPeerHost extends Required<PeerHostLike> {
  /** Adds a manager; the returned function removes it again. */
  add(manager: PeerHostLike): () => void;
  /** Number of managers. */
  readonly size: number;
}

export function createCombinedPeerHost(): CombinedPeerHost {
  const members = new Map<string, { manager: PeerHostLike; stop: () => void }>();
  const messageListeners = new Set<MessageListener>();
  const connectListeners = new Set<PeerListener>();
  const disconnectListeners = new Set<PeerListener>();
  const backListeners = new Set<() => void>();
  let next = 0;

  /** `<member>:<peer id of that member>` */
  const split = (peerId: string): [PeerHostLike | undefined, string] => {
    const at = peerId.indexOf(':');
    return [members.get(peerId.slice(0, at))?.manager, peerId.slice(at + 1)];
  };

  return {
    get size() {
      return members.size;
    },
    add(manager) {
      const key = String((next += 1));
      const stopMessages = manager.on('message', (peerId, data) => {
        for (const listener of [...messageListeners]) listener(`${key}:${peerId}`, data);
      });
      const stopConnects = manager.onPeerConnected?.((peerId) => {
        for (const listener of [...connectListeners]) listener(`${key}:${peerId}`);
      });
      const stopDisconnects = manager.onPeerDisconnected?.((peerId) => {
        for (const listener of [...disconnectListeners]) listener(`${key}:${peerId}`);
      });
      const stopBack = manager.onBack?.(() => {
        for (const listener of [...backListeners]) listener();
      });
      const stop = () => {
        stopMessages();
        stopConnects?.();
        stopDisconnects?.();
        stopBack?.();
        members.delete(key);
      };
      members.set(key, { manager, stop });
      return stop;
    },
    on(_event, listener) {
      messageListeners.add(listener);
      return () => {
        messageListeners.delete(listener);
      };
    },
    onPeerConnected(listener) {
      connectListeners.add(listener);
      return () => {
        connectListeners.delete(listener);
      };
    },
    onPeerDisconnected(listener) {
      disconnectListeners.add(listener);
      return () => {
        disconnectListeners.delete(listener);
      };
    },
    onBack(listener) {
      backListeners.add(listener);
      return () => {
        backListeners.delete(listener);
      };
    },
    sendToPeer(peerId, data) {
      const [manager, inner] = split(peerId);
      return manager?.sendToPeer(inner, data);
    },
    bufferedAmount(peerId) {
      const [manager, inner] = split(peerId);
      return manager?.bufferedAmount?.(inner) ?? null;
    },
    broadcast(data) {
      const sent = [...members.values()].map(({ manager }) => manager.broadcast(data));
      return !sent.includes(false);
    },
    getConnectedPeers() {
      return [...members].flatMap(([key, { manager }]) =>
        manager.getConnectedPeers().map((peer) => ({ ...peer, peerId: `${key}:${peer.peerId}` })),
      );
    },
  };
}
