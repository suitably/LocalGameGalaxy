/**
 * Resuming a room game after a host change [ID: MOD-ROOM-GAME-SNAPSHOT]
 *
 * The host's `RoomStatePeer` is the only authoritative copy of a room game. When another device
 * becomes host, it continues from the newest state it knows instead of starting over: the copy
 * its own guest peer received, or a snapshot every device keeps per party room (Stammtisch), which
 * also survives the app being closed. A snapshot is valid only for the same channel and `tag`
 * (the party's `statusAt` of the running game), so a later game never resumes an older one.
 */
import { storage, STORAGE_PREFIXES } from '../../lib/storage';
import type { RoomHost } from './roomSync';

interface RoomSnapshot<S> extends RoomHost<S> {
  channel: string;
  tag: string;
}

/**
 * A storage slot apart from the room's game snapshot, for a copy that no later game may overwrite
 * and that must not overwrite a game's (#1241).
 */
export interface SnapshotSlot<S> {
  /** Registered in `STORAGE_PREFIXES`; the room id is appended. */
  prefix: string;
  /** A copy that is longer than this is not kept (nor is the older one). */
  maxChars: number;
  /** Drops what a resume does not need before the copy is measured and stored. */
  slim?: (state: S) => S;
}

const keyOf = (roomId: string, prefix: string = STORAGE_PREFIXES.ROOM_GAME_SNAPSHOT) =>
  `${prefix}${roomId}`;

export function saveRoomSnapshot<S>(
  roomId: string,
  channel: string,
  tag: string,
  host: RoomHost<S>,
  slot?: SnapshotSlot<S>,
): void {
  const snap: RoomSnapshot<S> = {
    channel,
    tag,
    rev: host.rev,
    state: slot?.slim ? slot.slim(host.state) : host.state,
    ...(host.epoch === undefined ? {} : { epoch: host.epoch }),
  };
  const key = keyOf(roomId, slot?.prefix);
  if (slot && JSON.stringify(snap).length > slot.maxChars) storage.remove(key);
  else storage.setJson<RoomSnapshot<S>>(key, snap);
}

export function loadRoomSnapshot<S>(
  roomId: string,
  channel: string,
  tag: string,
  slot?: SnapshotSlot<S>,
): RoomHost<S> | null {
  const snap = storage.getJson<RoomSnapshot<S> | null>(keyOf(roomId, slot?.prefix), null);
  if (!snap || snap.channel !== channel || snap.tag !== tag || !(snap.rev > 0)) return null;
  return typeof snap.epoch === 'number'
    ? { state: snap.state, rev: snap.rev, epoch: snap.epoch }
    : { state: snap.state, rev: snap.rev };
}

/** Forgets the room's snapshot (it was used or turned down). */
export function dropRoomSnapshot<S>(roomId: string, slot?: SnapshotSlot<S>): void {
  storage.remove(keyOf(roomId, slot?.prefix));
}

/** A resumed state names the new host where the game keeps one (`hostId`: deal, restart). */
export function adoptHost<S>(state: S, hostId: string): S {
  const s = state as S & { hostId?: unknown };
  return typeof s?.hostId === 'string' ? { ...s, hostId } : state;
}

/** The newest of the known copies (highest `rev`, only started games), adopted by the new host. */
export function resumeFrom<S>(
  copies: (RoomHost<S> | null | undefined)[],
  adopt: (state: S) => S = (s) => s,
): RoomHost<S> | null {
  const started = copies.filter((c): c is RoomHost<S> => Boolean(c) && (c as RoomHost<S>).rev > 0);
  const newest = [...started].sort((a, b) => b.rev - a.rev)[0];
  if (!newest) return null;
  // The new run must start above every run any copy came from, not only the newest copy's.
  const epochs = started.flatMap((c) => (c.epoch === undefined ? [] : [c.epoch]));
  const resumed = { state: adopt(newest.state), rev: newest.rev };
  return epochs.length ? { ...resumed, epoch: Math.max(...epochs) } : resumed;
}
