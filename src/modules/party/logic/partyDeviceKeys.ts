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
 *
 * The signing key of a device (ADR-0017) is an attribute of its key, not a second way in: it is kept
 * with the first contact, and later only the device itself changes it, in a box made with its key
 * (`proveSigning`).
 */
import { sessionStorageSafe, storage, STORAGE_PREFIXES } from '../../../lib/storage';
import { isPackedPublicKey, type DeviceIdentity } from '../../room-game/sealed';

type Keys = Record<string, string>;

/** `at`: when the device vouched for the key, by its own clock; 0 on first contact. */
interface SigningKey {
  key: string;
  at: number;
}
type SigningKeys = Record<string, SigningKey>;

/**
 * Whether a signed message is from the device known as the player:
 * - `known`: yes;
 * - `unproven`: the device key is right, but it has not vouched for this signing key here;
 * - `foreign`: another device (a person decides, `rivalOf`).
 */
export type Sender = 'known' | 'unproven' | 'foreign';

interface KeyBook {
  keys: Keys;
  signing: SigningKeys;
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

const memberSignKey = (roomId: string) =>
  `${STORAGE_PREFIXES.STAMMTISCH_MEMBER_SIGN_KEYS}${roomId}`;

const members = (roomId: string): Keys | null =>
  storage.getJson<Keys | null>(memberKey(roomId), null);
const memberSigning = (roomId: string): SigningKeys =>
  storage.getJson<SigningKeys | null>(memberSignKey(roomId), null) ?? {};

function read(roomId: string): KeyBook {
  let book: Partial<KeyBook> = {};
  try {
    book = JSON.parse(sessionStorageSafe.get(sessionKey(roomId)) || '{}') as Partial<KeyBook>;
  } catch {
    // Unreadable: the devices are met anew.
  }
  const { keys = {}, signing = {}, rivals = {}, refused = {} } = book;
  const kept = members(roomId);
  return {
    keys: { ...keys, ...kept },
    signing: kept ? { ...signing, ...memberSigning(roomId) } : signing,
    rivals,
    refused,
  };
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
  save(roomId, {
    ...book,
    keys: { ...book.keys, [id]: key },
    // It belonged to the device before.
    signing: without(book.signing, id),
    rivals: without(book.rivals, id),
  });
  const kept = lasting && members(roomId);
  if (!kept) return;
  storage.setJson(memberKey(roomId), { ...kept, [id]: key });
  storage.setJson(memberSignKey(roomId), without(memberSigning(roomId), id));
}

function setSigning(roomId: string, id: string, signing: SigningKey, lasting = true): void {
  const book = read(roomId);
  save(roomId, { ...book, signing: { ...book.signing, [id]: signing } });
  if (lasting && members(roomId))
    storage.setJson(memberSignKey(roomId), { ...memberSigning(roomId), [id]: signing });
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

  /**
   * Who sent a message that is signed with the keys it names. A device met for the first time is
   * learned, with both keys; an unknown second device is noted for the user (`rivalOf`) unless
   * `asks` is false.
   */
  meet(
    roomId: string,
    id: string,
    { seal, sign }: DeviceIdentity,
    { asks = true } = {},
  ): { sender: Sender; news: boolean } {
    const { keys, signing } = read(roomId);
    const known = own(keys, id);
    if (known === undefined) {
      const news = this.learn(roomId, id, seal);
      if (news) setSigning(roomId, id, { key: sign, at: 0 });
      return { sender: news ? 'known' : 'foreign', news };
    }
    if (known !== seal) return { sender: 'foreign', news: asks && this.learn(roomId, id, seal) };
    return { sender: own(signing, id)?.key === sign ? 'known' : 'unproven', news: false };
  },

  /**
   * The known device of player `id` vouched for its signing key, in a box only it can make. An
   * older box that somebody sends again changes nothing.
   */
  proveSigning(roomId: string, id: string, { sign, at }: { sign: unknown; at: unknown }): boolean {
    if (!isPackedPublicKey(sign) || typeof at !== 'number' || !Number.isSafeInteger(at))
      return false;
    const { keys, signing } = read(roomId);
    if (own(keys, id) === undefined || at <= (own(signing, id)?.at ?? 0)) return false;
    setSigning(roomId, id, { key: sign, at });
    return true;
  },

  /** The known key of every player of the room. */
  all: (roomId: string): Readonly<Keys> => read(roomId).keys,

  keyOf: (roomId: string, id: string): string | undefined => own(read(roomId).keys, id),

  /** Whether player `id` ever signed a message here. */
  signs: (roomId: string, id: string): boolean => own(read(roomId).signing, id) !== undefined,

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
    if (kept) {
      storage.setJson(memberKey(roomId), without(kept, id));
      storage.setJson(memberSignKey(roomId), without(memberSigning(roomId), id));
    }
    const { keys, signing, rivals, refused } = read(roomId);
    save(roomId, {
      keys: without(keys, id),
      signing: without(signing, id),
      rivals: without(rivals, id),
      refused: without(refused, id),
    });
  },

  /** This device saved the room as a Stammtisch: the others' keys are kept for good. */
  keepMembers(roomId: string, myId: string): void {
    if (members(roomId)) return;
    const { keys, signing } = read(roomId);
    storage.setJson(memberKey(roomId), without(keys, myId));
    storage.setJson(memberSignKey(roomId), without(signing, myId));
  },

  /** The Stammtisch is no longer saved here. */
  forgetMembers(roomId: string): void {
    storage.remove(memberKey(roomId));
    storage.remove(memberSignKey(roomId));
  },

  /** This device left the room; the members of a saved Stammtisch stay known. */
  forget: (roomId: string): void => sessionStorageSafe.remove(sessionKey(roomId)),
};
