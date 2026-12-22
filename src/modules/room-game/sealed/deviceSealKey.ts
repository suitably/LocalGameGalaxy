/**
 * The key pair a device is known by in a party room [ID: MODULE-ROOM-DEVICE-SEAL-KEY]
 *
 * One ECDH pair per party player id. The device announces the public key with its presence, and the
 * others keep the first one they hear (`modules/party/logic/partyStandby.ts`), so the pair has to
 * survive a reload. It lives in IndexedDB as a non-extractable `CryptoKey`: a script can use the
 * private key on this device but not read it. Without IndexedDB it lives until the reload; without
 * WebCrypto there is none.
 */
import { createDatabaseExports } from '../../async-game';
import { generateSealKeyPair, packPublicKey } from './sealCrypto';
import { isSealingSupported } from './sealChannel';

const DB_NAME = 'lgg_device_keys';
const STORE = 'keys';
/** Party player ids are per tab, so old pairs would pile up. */
const KEEP_MS = 90 * 24 * 60 * 60 * 1000;

interface StoredPair {
  id: string;
  pair: CryptoKeyPair;
  usedAt: number;
}

const db = createDatabaseExports(DB_NAME, 1, (event) => {
  (event.target as IDBOpenDBRequest).result.createObjectStore(STORE, { keyPath: 'id' });
});

const pairs = new Map<string, Promise<CryptoKeyPair | null>>();

async function loadPair(id: string): Promise<CryptoKeyPair | null> {
  if (!isSealingSupported()) return null;
  try {
    const usedAt = Date.now();
    const stored = await db.getAll<StoredPair>(STORE);
    const pair = stored.find((s) => s.id === id)?.pair ?? (await generateSealKeyPair());
    await db.putItem<StoredPair>(STORE, { id, pair, usedAt });
    for (const s of stored) {
      if (s.id !== id && usedAt - s.usedAt > KEEP_MS) await db.deleteByKey(STORE, s.id);
    }
    return pair;
  } catch {
    return generateSealKeyPair().catch(() => null);
  }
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
