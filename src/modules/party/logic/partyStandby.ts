/**
 * Which device may hold a copy of a running game with secrets [ID: LOGIC-PARTY-STANDBY] (ADR-0015)
 *
 * Everything in a party room is said by devices that only claim an id, so this part does not
 * believe the room:
 * - Each device keeps the first public key it hears for a player id (trust on first use). A later
 *   key for the same id is ignored, so nobody can take over the id of a standby host or of the host.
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
  /** On the host: the standby its player chose. */
  chosen?: string;
  /** On an old host: the player it handed the room to. */
  handedTo?: string;
  hostId?: string;
  /** The host before the current one; a new host takes the game from it. */
  hostBefore?: string;
}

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
  id && Object.hasOwn(book.keys, id) ? { id, key: book.keys[id] } : null;

/** The book after `hostId` became host: a choice ends with the host that made it. */
function withHost(book: StandbyBook, hostId: string, myId: string): StandbyBook {
  if (book.hostId === hostId) return book;
  if (!book.hostId) return { ...book, hostId };
  const { keys, hostId: hostBefore, chosen, handedTo } = book;
  const next: StandbyBook = { keys, hostId, hostBefore };
  // This device stops hosting: its standby host may still ask for the last state.
  if (hostBefore === myId) next.handedTo = handedTo ?? chosen;
  return next;
}

export const partyStandby = {
  /** Keeps the first key heard for a player; true when it is new. */
  learnKey(roomId: string, id: string, key: unknown): boolean {
    if (!isPackedPublicKey(key)) return false;
    const book = read(roomId);
    if (known(book, id)) return false;
    write(roomId, { ...book, keys: { ...book.keys, [id]: key } });
    return true;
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
    const book = withHost(before, hostId, myId);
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
