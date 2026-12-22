/**
 * Which device is which player [ID: LOGIC-PARTY-DEVICE-KEYS] (#1228, ADR-0015)
 *
 * Everything in a party room is said by devices that only claim an id, so each device keeps the
 * first public key it hears for a player id (trust on first use). A second key for the same id is
 * another device: it may be somebody posing as the player, or the player after losing the key
 * (cleared storage, new browser). It changes nothing until this device's user decides:
 * `trust` puts the new device in the place of the old one, `refuse` keeps the old one for good.
 * `deviceCode.ts` is what the two people compare.
 *
 * Kept per room in the session storage. In a saved Stammtisch the keys are kept for good
 * (`keepMembers`), because members keep their id, which all others know: without that, anyone could
 * pose as a member who is away. Public keys and ids only.
 */
import { sessionStorageSafe, storage, STORAGE_PREFIXES } from '../../../lib/storage';
import { isPackedPublicKey } from '../../room-game/sealed';

type Keys = Record<string, string>;

interface KeyBook {
  keys: Keys;
  /**
   * The second key per player that nobody decided on yet. The first one stays until the answer, so
   * the question never changes while somebody reads it.
   */
  rivals: Keys;
  /** Keys this device's user turned down, per player. */
  refused: Record<string, string[]>;
}

/** After so many refusals nobody is asked about a player again, until the player is removed. */
export const MAX_REFUSED = 5;

const sessionKey = (roomId: string) => `${STORAGE_PREFIXES.PARTY_DEVICE_KEYS}${roomId}`;
const memberKey = (roomId: string) => `${STORAGE_PREFIXES.STAMMTISCH_MEMBER_KEYS}${roomId}`;

const members = (roomId: string): Keys | null =>
  storage.getJson<Keys | null>(memberKey(roomId), null);

function read(roomId: string): KeyBook {
  let book: Partial<KeyBook> = {};
  try {
    book = JSON.parse(sessionStorageSafe.get(sessionKey(roomId)) || '{}') as Partial<KeyBook>;
  } catch {
    // Unreadable: the devices are met anew.
  }
  const { keys = {}, rivals = {}, refused = {} } = book;
  return { keys: { ...keys, ...members(roomId) }, rivals, refused };
}

const save = (roomId: string, book: KeyBook) =>
  sessionStorageSafe.set(sessionKey(roomId), JSON.stringify(book));

const without = <T>(record: Record<string, T>, id: string): Record<string, T> =>
  Object.fromEntries(Object.entries(record).filter(([other]) => other !== id));

const own = <T>(record: Record<string, T>, id: string): T | undefined =>
  Object.hasOwn(record, id) ? record[id] : undefined;

/** `key` is player `id`'s from now on. */
function setKey(roomId: string, id: string, key: string, lasting = true): void {
  const book = read(roomId);
  save(roomId, { ...book, keys: { ...book.keys, [id]: key }, rivals: without(book.rivals, id) });
  const kept = lasting && members(roomId);
  if (kept) storage.setJson(memberKey(roomId), { ...kept, [id]: key });
}

export const partyDeviceKeys = {
  /**
   * A device announced `key` for player `id`; true when that is news. `lasting: false` for this
   * device's own player: its own key is loaded anew each time.
   */
  learn(roomId: string, id: string, key: unknown, { lasting = true } = {}): boolean {
    if (!isPackedPublicKey(key)) return false;
    const book = read(roomId);
    const known = own(book.keys, id);
    if (known === undefined) {
      setKey(roomId, id, key, lasting);
      return true;
    }
    if (known === key || own(book.rivals, id) !== undefined) return false;
    const refused = own(book.refused, id) ?? [];
    if (refused.includes(key) || refused.length >= MAX_REFUSED) return false;
    save(roomId, { ...book, rivals: { ...book.rivals, [id]: key } });
    return true;
  },

  /** The known key of every player of the room. */
  all: (roomId: string): Readonly<Keys> => read(roomId).keys,

  keyOf: (roomId: string, id: string): string | undefined => own(read(roomId).keys, id),

  /** A second key for `id` that waits for a decision. */
  rivalOf: (roomId: string, id: string): string | undefined => own(read(roomId).rivals, id),

  /** All second keys that wait for a decision, by player id. */
  rivals: (roomId: string): Readonly<Keys> => read(roomId).rivals,

  /** The user let the device with `key` in as player `id`. */
  trust: (roomId: string, id: string, key: string): void => setKey(roomId, id, key),

  /** The user turned the device with `key` down; the known one stays. */
  refuse(roomId: string, id: string, key: string): void {
    const book = read(roomId);
    const refused = [...(own(book.refused, id) ?? []), key];
    const rivals = own(book.rivals, id) === key ? without(book.rivals, id) : book.rivals;
    save(roomId, { ...book, rivals, refused: { ...book.refused, [id]: refused } });
  },

  /** The player was removed; whoever joins with this id next is met anew. */
  forgetPlayer(roomId: string, id: string): void {
    const kept = members(roomId);
    if (kept) storage.setJson(memberKey(roomId), without(kept, id));
    const { keys, rivals, refused } = read(roomId);
    save(roomId, {
      keys: without(keys, id),
      rivals: without(rivals, id),
      refused: without(refused, id),
    });
  },

  /** This device saved the room as a Stammtisch: the others' keys are kept for good. */
  keepMembers(roomId: string, myId: string): void {
    if (!members(roomId)) storage.setJson(memberKey(roomId), without(read(roomId).keys, myId));
  },

  /** The Stammtisch is no longer saved here. */
  forgetMembers: (roomId: string): void => storage.remove(memberKey(roomId)),

  /** This device left the room; the members of a saved Stammtisch stay known. */
  forget: (roomId: string): void => sessionStorageSafe.remove(sessionKey(roomId)),
};
