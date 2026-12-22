/**
 * Room peers that outlive their game page [ID: MOD-ROOM-GAME-REGISTRY]
 *
 * A player may leave a running game for the party lobby and come back (#657). The game's state
 * lives in its `RoomStatePeer` (on the host: the only copy), so `useRoomReducer` keeps one peer
 * per channel, player and role here instead of stopping it on unmount. The host's peer keeps
 * answering guests and applying their actions while the host is in the lobby. Peers end with
 * their game: the party calls `releaseRoomPeers(roomId)` when a game is launched or ended.
 *
 * The party also tells the kept peers who hosts the room (`setRoomRole`), so a game can follow a
 * host change while no page shows it (ADR-0015).
 */

/** A device and the public key it is known by in this room (`sealed/deviceSealKey.ts`). */
export interface KnownDevice {
  id: string;
  key: string;
}

/** Who hosts a party room, and which device may hold a copy of a game with secrets. */
export interface RoomRole {
  hostId: string;
  /** The one standby device the host chose, if any: only it may keep a mirror. */
  standbyId: string | null;
  /** Set only on the device that runs the room, by its own decision: who gets the mirror. */
  mirrorTo?: KnownDevice | null;
  /** The host (on a new host: the one before it): only a mirror sealed by it is accepted. */
  mirrorFrom?: KnownDevice | null;
}

interface KeptPeer {
  stop(): void;
  /** The room's host or its standby host changed. */
  setRoomRole?(role: RoomRole): void;
  /** Whether this device could run the game on from here (it runs it, or holds a fresh mirror). */
  readonly canContinue?: boolean;
  /** Resolves when everything this peer had to send so far is out; only peers that send later. */
  idle?(): Promise<void>;
  /** Since when this device hosts the room and waits for the game from the old host, or `null`. */
  readonly waitingSince?: number | null;
  /** Gives up waiting: this device starts the game again from the beginning. */
  startAgain?(): void;
}

interface Entry {
  roomId: string;
  peer: KeptPeer;
}

const peers = new Map<string, Entry>();
const roles = new Map<string, RoomRole>();

/** The kept peer for `key`, or a new one from `create` that is kept from now on. */
export function retainRoomPeer<P extends KeptPeer>(
  key: string,
  roomId: string,
  create: () => P,
): P {
  const found = peers.get(key);
  if (found) return found.peer as P;
  const peer = create();
  peers.set(key, { roomId, peer });
  const role = roles.get(roomId);
  if (role) peer.setRoomRole?.(role);
  return peer;
}

/** The party's word on who hosts `roomId`; kept for peers created later. Repeats are ignored. */
export function setRoomRole(roomId: string, role: RoomRole): void {
  const known = roles.get(roomId);
  if (known && JSON.stringify(known) === JSON.stringify(role)) return;
  roles.set(roomId, role);
  for (const { roomId: id, peer } of peers.values()) if (id === roomId) peer.setRoomRole?.(role);
}

/** Forgets who hosts `roomId` (this device left it). */
export function forgetRoomRole(roomId: string): void {
  roles.delete(roomId);
}

/** Whether a game with secrets kept here for `roomId` could go on if this device became host. */
export function canContinueRoomGame(roomId: string): boolean {
  return [...peers.values()].some((e) => e.roomId === roomId && e.peer.canContinue === true);
}

/** The kept game of `roomId` that waits for its state from the old host, or `null`. */
export function waitingRoomGame(roomId: string): { since: number; startAgain: () => void } | null {
  for (const { roomId: id, peer } of peers.values()) {
    if (id !== roomId || peer.waitingSince == null) continue;
    return { since: peer.waitingSince, startAgain: () => peer.startAgain?.() };
  }
  return null;
}

/** Until the kept peers of `roomId` have sent what they had to; `null` if none sends later. */
export function roomPeersIdle(roomId: string): Promise<unknown> | null {
  const busy = [...peers.values()].flatMap(({ roomId: id, peer }) =>
    id === roomId && peer.idle ? [peer.idle()] : [],
  );
  return busy.length > 0 ? Promise.all(busy) : null;
}

/** Removes the kept peer for `key` from the registry and returns it (the caller stops it). */
export function takeRoomPeer<P extends KeptPeer>(key: string): P | null {
  const found = peers.get(key);
  if (!found) return null;
  peers.delete(key);
  return found.peer as P;
}

/** Stops and forgets every kept peer of a room (its game ended or a new one starts). */
export function releaseRoomPeers(roomId: string): void {
  for (const [key, entry] of peers) {
    if (entry.roomId !== roomId) continue;
    entry.peer.stop();
    peers.delete(key);
  }
}

/** Number of kept peers (tests). */
export function keptRoomPeerCount(): number {
  return peers.size;
}
