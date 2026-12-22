/**
 * A sealed game kept across a reload of its host's page [ID: MODULE-PARTY-SEALED-KEEP]
 *
 * Opt-in per game. The state holds the secrets, so it stays in this tab's session storage, only
 * while this device is the room's host: it is removed when the host changes and when the device
 * leaves the room. It counts only for the game run it was saved in, and only if the game still
 * recognises its shape (a reload can bring a newer app version).
 */
import { STORAGE_PREFIXES, sessionStorageSafe, storage } from '../../../lib/storage';
import type { HandledIds } from '../../room-game/sealed';
import type { PartyRoomState } from './universalPartyManager';

/** Raise when the envelope changes; the game's `isState` covers its own state. */
const VERSION = 2;

/** What a game supplies to be kept. */
export interface SealedKeep<S> {
  isState: (value: unknown) => value is S;
  /** The state to write: without the secrets that are not needed any more. */
  forKeeping: (state: S) => S;
}

export interface KeptSealedGame<S> {
  state: S;
  /** Ids of the early moves `state` contains, by player, so none counts twice after the reload. */
  handled: HandledIds;
}

const keyOf = (roomId: string) => `${STORAGE_PREFIXES.SEALED_GAME}${roomId}`;

/** The room as this device last heard it. */
const roomOf = (roomId: string): PartyRoomState | null =>
  storage.getJson<PartyRoomState | null>(`${STORAGE_PREFIXES.PARTY_STATE}${roomId}`, null);

/** Whether `myId` hosts the room and is still in it, however it got the room. */
const hosts = (room: PartyRoomState | null, myId: string): boolean =>
  room?.hostId === myId && Array.isArray(room.players) && room.players.some((p) => p.id === myId);

export const forgetSealedGame = (roomId: string): void => sessionStorageSafe.remove(keyOf(roomId));

export function keepSealedGame<S>(
  roomId: string,
  channel: string,
  myId: string,
  keep: SealedKeep<S>,
  state: S,
  handled: HandledIds,
): void {
  const room = roomOf(roomId);
  // A late move can still reach an old host's peer: it writes nothing back.
  if (!hosts(room, myId)) return forgetSealedGame(roomId);
  const kept = { v: VERSION, channel, run: room?.statusAt ?? 0, handled };
  sessionStorageSafe.set(keyOf(roomId), JSON.stringify({ ...kept, state: keep.forKeeping(state) }));
}

const isHandledIds = (value: unknown): value is HandledIds =>
  typeof value === 'object' &&
  value !== null &&
  Object.values(value).every(
    (ids) => Array.isArray(ids) && ids.every((id) => typeof id === 'string'),
  );

export function keptSealedGame<S>(
  roomId: string,
  channel: string,
  myId: string,
  keep: SealedKeep<S>,
): KeptSealedGame<S> | null {
  const room = roomOf(roomId);
  if (!hosts(room, myId)) return null;
  let kept: unknown;
  try {
    kept = JSON.parse(sessionStorageSafe.get(keyOf(roomId), 'null'));
  } catch {
    return null;
  }
  if (typeof kept !== 'object' || kept === null) return null;
  const { v, channel: from, run, state, handled } = kept as Record<string, unknown>;
  if (v !== VERSION || from !== channel || run !== (room?.statusAt ?? 0)) return null;
  if (!isHandledIds(handled)) return null;
  return keep.isState(state) ? { state, handled } : null;
}
