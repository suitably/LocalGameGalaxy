/**
 * The key pair a device is known by in a party room [ID: MODULE-ROOM-DEVICE-SEAL-KEY]
 *
 * One ECDH pair per party player id. The device announces the public key with its presence, and the
 * others keep the first one they hear (`modules/party/logic/partyDeviceKeys.ts`), so the pair has to
 * survive a reload. It lives in IndexedDB as a non-extractable `CryptoKey`: a script can use the
 * private key on this device but not read it. Where IndexedDB fails (some private windows) it lives
 * in the tab's session storage, readable, because a new key after every reload would be a new device
 * to the others. Without WebCrypto there is none.
 */
import { createDatabaseExports } from '../../async-game';
import { sessionStorageSafe, STORAGE_PREFIXES } from '../../../lib/storage';
import { generateSealKeyPair, importSealKeyPair, packPublicKey } from './sealCrypto';
import { isSealingSupported } from './sealChannel';

const DB_NAME = 'lgg_device_keys';
const STORE = 'keys';
/**
 * Party player ids are per tab, so old pairs would pile up. Long, because a Stammtisch member who
 * stayed away must still be known.
 */
const KEEP_MS = 2 * 365 * 24 * 60 * 60 * 1000;

interface StoredPair {
  id: string;
  pair: CryptoKeyPair;
  usedAt: number;
}

const db = createDatabaseExports(DB_NAME, 1, (event) => {
  (event.target as IDBOpenDBRequest).result.createObjectStore(STORE, { keyPath: 'id' });
});

/** Players whose pair lives in this tab only, because IndexedDB does not work here. */
const tabOnly = new Set<string>();

/** Whether player `playerId` is a new device to the others once this tab is closed. */
export const isDeviceKeyTemporary = (playerId: string): boolean => tabOnly.has(playerId);

const pairs = new Map<string, Promise<CryptoKeyPair | null>>();

const sessionKey = (id: string) => `${STORAGE_PREFIXES.DEVICE_KEY_PAIR}${id}`;

async function loadPair(id: string): Promise<CryptoKeyPair | null> {
  if (!isSealingSupported()) return null;
  try {
    const usedAt = Date.now();
    const stored = await db.getAll<StoredPair>(STORE);
    const known = stored.find((s) => s.id === id)?.pair;
    // Made earlier in this tab, while IndexedDB failed: that is the key the others know.
    if (!known && sessionStorageSafe.get(sessionKey(id))) return await sessionPair(id);
    const pair = known ?? (await generateSealKeyPair());
    const saved = db.putItem<StoredPair>(STORE, { id, pair, usedAt });
    // A key that is stored stays the key, even if the note of its use fails (storage full).
    await (known ? saved.catch(() => {}) : saved);
    for (const s of stored) {
      if (s.id !== id && usedAt - s.usedAt > KEEP_MS) {
        await db.deleteByKey(STORE, s.id).catch(() => {});
      }
    }
    return pair;
  } catch {
    return sessionPair(id).catch(() => null);
  }
}

/** The pair kept in the tab's session storage, or a new one put there. */
async function sessionPair(id: string): Promise<CryptoKeyPair> {
  tabOnly.add(id);
  const key = sessionKey(id);
  const stored = sessionStorageSafe.get(key);
  if (stored) return importSealKeyPair(JSON.parse(stored) as JsonWebKey);
  const pair = await generateSealKeyPair(true);
  sessionStorageSafe.set(
    key,
    JSON.stringify(await crypto.subtle.exportKey('jwk', pair.privateKey)),
  );
  return pair;
}

/** This device's key pair as player `playerId`. */
export function deviceSealKeys(playerId: string): Promise<CryptoKeyPair | null> {
  let pair = pairs.get(playerId);
  if (!pair) {
    pair = loadPair(playerId);
    pairs.set(playerId, pair);
  }
  return pair;
}

/** The public half as short text, for the presence ping. */
export async function devicePublicKey(playerId: string): Promise<string | null> {
  const pair = await deviceSealKeys(playerId);
  return pair ? packPublicKey(pair.publicKey) : null;
}
