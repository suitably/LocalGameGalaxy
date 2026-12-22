/**
 * Which device may hold a copy of a running game with secrets [ID: LOGIC-PARTY-STANDBY] (ADR-0015)
 *
 * Everything in a party room is said by devices that only claim an id, so this part does not
 * believe the room:
 * - A device is known by its public key (`partyDeviceKeys.ts`). While a second key claims the same
 *   id, no mirror goes to or comes from that id; it does again once the user decided which device
 *   is the player.
 * - Who gets the copy is decided on the host's own device: the one standby its player chose
 *   (`choose`), or the player it hands the room to (`handTo`).
 *
 * Kept per room in the session storage (ids only), so a reload changes nothing.
 */
import { sessionStorageSafe, STORAGE_PREFIXES } from '../../../lib/storage';
import type { KnownDevice, RoomRole } from '../../room-game';
import { chosenStandbyId } from './hostJoin';
import { partyDeviceKeys } from './partyDeviceKeys';
import type { PartyRoomState, StandbyChoice } from './universalPartyManager';

interface StandbyBook {
  /** On the host: the standby its player chose. */
  chosen?: string;
  /** On an old host: the player it handed the room to. */
  handedTo?: string;
  hostId?: string;
  /** The host before the current one; a new host takes the game from it. */
  hostBefore?: string;
  /** `statusAt` of the running game this device got with the room and does not run yet. */
  inherited?: number;
}

/** Whether a device can be the backup: no key heard yet, or two devices claim to be this player. */
export type StandbyStatus = 'ready' | 'noKey' | 'disputed';

const storageKey = (roomId: string) => `${STORAGE_PREFIXES.PARTY_STANDBY}${roomId}`;

function read(roomId: string): StandbyBook {
  try {
    return JSON.parse(sessionStorageSafe.get(storageKey(roomId)) || '{}') as StandbyBook;
  } catch {
    return {};
  }
}

const write = (roomId: string, book: StandbyBook) =>
  sessionStorageSafe.set(storageKey(roomId), JSON.stringify(book));

function known(roomId: string, id: string | null | undefined): KnownDevice | null {
  const key = id ? partyDeviceKeys.keyOf(roomId, id) : undefined;
  return id && key && !partyDeviceKeys.rivalOf(roomId, id) ? { id, key } : null;
}

/** The book after `hostId` became host: a choice ends with the host that made it. */
function withHost(book: StandbyBook, state: PartyRoomState, myId: string): StandbyBook {
  const { hostId } = state;
  if (book.hostId === hostId) return book;
  if (!book.hostId) return { ...book, hostId };
  const { hostId: hostBefore, chosen, handedTo } = book;
  const next: StandbyBook = { hostId, hostBefore };
  if (hostId === myId && state.status === 'in_game') next.inherited = state.statusAt ?? 0;
  // This device stops hosting: its standby host may still ask for the last state.
  if (hostBefore === myId) next.handedTo = handedTo ?? chosen;
  return next;
}

export const partyStandby = {
  status(roomId: string, id: string): StandbyStatus {
    if (partyDeviceKeys.rivalOf(roomId, id)) return 'disputed';
    return known(roomId, id) ? 'ready' : 'noKey';
  },

  /** Whether this device became host during the running game and does not run that game yet. */
  inheritsGame(state: PartyRoomState): boolean {
    return state.status === 'in_game' && read(state.roomId).inherited === (state.statusAt ?? 0);
  },

  /** This device runs the inherited game now (or started it again). */
  gameArrived(roomId: string): void {
    const book = read(roomId);
    if (book.inherited !== undefined) write(roomId, { ...book, inherited: undefined });
  },

  /** The standby this device chose as host. */
  chosen: (roomId: string): string | null => read(roomId).chosen ?? null,

  /** Host: notes the choice and returns what the room is told. */
  choose(state: PartyRoomState, id: string | null, now: number): StandbyChoice {
    write(state.roomId, { ...read(state.roomId), chosen: id ?? undefined });
    const at = Math.max(now, (state.standby?.at ?? 0) + 1);
    return { id, epoch: state.hostEpoch ?? 0, at };
  },

  /** Host: `id` gets the running game with the room. */
  handTo(roomId: string, id: string): void {
    write(roomId, { ...read(roomId), handedTo: id });
  },

  /** Who hosts, who may keep a mirror, and on this device: to whom or from whom. */
  roleFor(state: PartyRoomState, myId: string): RoomRole {
    const { roomId, hostId } = state;
    const before = read(roomId);
    const book = withHost(before, state, myId);
    if (book !== before) write(roomId, book);
    const standbyId = chosenStandbyId(state);
    const { hostBefore = null } = book;
    if (hostId === myId) {
      const mirrorTo = standbyId === book.chosen ? known(roomId, standbyId) : null;
      const mirrorFrom = known(roomId, hostBefore);
      return { hostId, hostBefore, standbyId, mirrorTo, mirrorFrom };
    }
    const mirrorTo = book.handedTo === hostId ? known(roomId, hostId) : null;
    return { hostId, hostBefore, standbyId, mirrorTo, mirrorFrom: known(roomId, hostId) };
  },

  forget(roomId: string): void {
    sessionStorageSafe.remove(storageKey(roomId));
    partyDeviceKeys.forget(roomId);
  },
};
