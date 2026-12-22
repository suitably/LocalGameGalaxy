/**
 * Which device may hold a copy of a running game with secrets [ID: LOGIC-PARTY-STANDBY] (ADR-0015)
 *
 * Everything in a party room is said by devices that only claim an id, so this part does not
 * believe the room:
 * - Each device keeps the first public key it hears for a player id (trust on first use). When a
 *   second key claims the same id, one of the two is not that player, and which one cannot be told:
 *   no mirror goes to or comes from that id until the host removes the player from the room.
 * - Who gets the copy is decided on the host's own device: the one standby its player chose
 *   (`choose`), or the player it hands the room to (`handTo`).
 *
 * Kept per room in the session storage (public keys and ids only), so a reload changes nothing.
 */
import { sessionStorageSafe, STORAGE_PREFIXES } from '../../../lib/storage';
import { isPackedPublicKey } from '../../room-game/sealed';
import type { KnownDevice, RoomRole } from '../../room-game';
import { chosenStandbyId } from './hostJoin';
import type { PartyRoomState, StandbyChoice } from './universalPartyManager';

interface StandbyBook {
  keys: Record<string, string>;
  /** Ids that more than one key claimed. */
  disputed?: string[];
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
    const book = JSON.parse(sessionStorageSafe.get(storageKey(roomId)) || '{}') as StandbyBook;
    return { ...book, keys: book.keys ?? {} };
  } catch {
    return { keys: {} };
  }
}

const write = (roomId: string, book: StandbyBook) =>
  sessionStorageSafe.set(storageKey(roomId), JSON.stringify(book));

const known = (book: StandbyBook, id: string | null | undefined): KnownDevice | null =>
  id && Object.hasOwn(book.keys, id) && !book.disputed?.includes(id)
    ? { id, key: book.keys[id] }
    : null;

/** The book after `hostId` became host: a choice ends with the host that made it. */
function withHost(book: StandbyBook, state: PartyRoomState, myId: string): StandbyBook {
  const { hostId } = state;
  if (book.hostId === hostId) return book;
  if (!book.hostId) return { ...book, hostId };
  const { keys, disputed, hostId: hostBefore, chosen, handedTo } = book;
  const next: StandbyBook = { keys, disputed, hostId, hostBefore };
  if (hostId === myId && state.status === 'in_game') next.inherited = state.statusAt ?? 0;
  // This device stops hosting: its standby host may still ask for the last state.
  if (hostBefore === myId) next.handedTo = handedTo ?? chosen;
  return next;
}

export const partyStandby = {
  /** Keeps the first key heard for a player and notes a second one; true when that is news. */
  learnKey(roomId: string, id: string, key: unknown): boolean {
    if (!isPackedPublicKey(key)) return false;
    const book = read(roomId);
    if (Object.hasOwn(book.keys, id)) {
      if (book.keys[id] === key || book.disputed?.includes(id)) return false;
      write(roomId, { ...book, disputed: [...(book.disputed ?? []), id] });
      return true;
    }
    write(roomId, { ...book, keys: { ...book.keys, [id]: key } });
    return true;
  },

  status(roomId: string, id: string): StandbyStatus {
    const book = read(roomId);
    if (book.disputed?.includes(id)) return 'disputed';
    return known(book, id) ? 'ready' : 'noKey';
  },

  /** Host: the player was removed; whoever joins with this id next is met anew. */
  forgetPlayer(roomId: string, id: string): void {
    const book = read(roomId);
    const keys = Object.fromEntries(Object.entries(book.keys).filter(([other]) => other !== id));
    write(roomId, { ...book, keys, disputed: book.disputed?.filter((other) => other !== id) });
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
    if (hostId === myId) {
      const mirrorTo = standbyId === book.chosen ? known(book, standbyId) : null;
      return { hostId, standbyId, mirrorTo, mirrorFrom: known(book, book.hostBefore) };
    }
    const mirrorTo = book.handedTo === hostId ? known(book, hostId) : null;
    return { hostId, standbyId, mirrorTo, mirrorFrom: known(book, hostId) };
  },

  forget: (roomId: string): void => sessionStorageSafe.remove(storageKey(roomId)),
};
