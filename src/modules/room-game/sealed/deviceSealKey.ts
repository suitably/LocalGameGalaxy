/**
 * The key pair a device is known by in a party room [ID: MODULE-ROOM-DEVICE-SEAL-KEY]
 *
 * One ECDH pair per party player id. The device announces the public key with its presence, and the
 * others keep the first one they hear (`modules/party/logic/partyDeviceKeys.ts`), so the pair has to
 * survive a reload. It lives in IndexedDB as a non-extractable `CryptoKey`: a script can use the
 * private key on this device but not read it. Where IndexedDB fails (some private windows) it lives
 * in the tab's session storage, readable, because a new key after every reload would be a new device
 * to the others. Without WebCrypto there is none.
 *
 * The same record holds the ECDSA pair the device signs room messages with (ADR-0017). A record from
 * before that gets one; the others learn it through the device key (`partyDeviceKeys.ts`).
 */
import { createDatabaseExports } from '../../async-game';
import { sessionStorageSafe, STORAGE_PREFIXES } from '../../../lib/storage';
import { generateSealKeyPair, importSealKeyPair, packPublicKey } from './sealCrypto';
import { isSealingSupported } from './sealChannel';
import { generateSignKeyPair, importSignKeyPair, type DeviceIdentity } from './signCrypto';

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
  /** Missing in records from before ADR-0017. */
  sign?: CryptoKeyPair;
  usedAt: number;
}

/** What a device proves itself with: `pair` opens and makes boxes, `sign` signs. */
interface DeviceKeys {
  pair: CryptoKeyPair;
  sign: CryptoKeyPair;
}

const db = createDatabaseExports(DB_NAME, 1, (event) => {
  (event.target as IDBOpenDBRequest).result.createObjectStore(STORE, { keyPath: 'id' });
});

/** Players whose pair lives in this tab only, because IndexedDB does not work here. */
const tabOnly = new Set<string>();

/** Whether player `playerId` is a new device to the others once this tab is closed. */
export const isDeviceKeyTemporary = (playerId: string): boolean => tabOnly.has(playerId);

const loaded = new Map<string, Promise<DeviceKeys | null>>();

const sessionKey = (id: string) => `${STORAGE_PREFIXES.DEVICE_KEY_PAIR}${id}`;
const sessionSignKey = (id: string) => `${STORAGE_PREFIXES.DEVICE_SIGN_PAIR}${id}`;

async function loadKeys(id: string): Promise<DeviceKeys | null> {
  if (!isSealingSupported()) return null;
  try {
    const usedAt = Date.now();
    const stored = await db.getAll<StoredPair>(STORE);
    const known = stored.find((s) => s.id === id);
    // Made earlier in this tab, while IndexedDB failed: that is the key the others know.
    if (!known && sessionStorageSafe.get(sessionKey(id))) return await sessionKeys(id);
    const pair = known?.pair ?? (await generateSealKeyPair());
    const sign = known?.sign ?? (await generateSignKeyPair());
    const saved = db.putItem<StoredPair>(STORE, { id, pair, sign, usedAt });
    // A key that is stored stays the key, even if the note of its use fails (storage full).
    await (known ? saved.catch(() => {}) : saved);
    for (const s of stored) {
      if (s.id !== id && usedAt - s.usedAt > KEEP_MS) {
        await db.deleteByKey(STORE, s.id).catch(() => {});
      }
    }
    return { pair, sign };
  } catch {
    return sessionKeys(id).catch(() => null);
  }
}

/** The pairs kept in the tab's session storage, or new ones put there. */
async function sessionKeys(id: string): Promise<DeviceKeys> {
  tabOnly.add(id);
  const pair = await sessionPair(sessionKey(id), generateSealKeyPair, importSealKeyPair);
  const sign = await sessionPair(sessionSignKey(id), generateSignKeyPair, importSignKeyPair);
  return { pair, sign };
}

async function sessionPair(
  key: string,
  generate: (extractable: boolean) => Promise<CryptoKeyPair>,
  load: (jwk: JsonWebKey) => Promise<CryptoKeyPair>,
): Promise<CryptoKeyPair> {
  const stored = sessionStorageSafe.get(key);
  if (stored) return load(JSON.parse(stored) as JsonWebKey);
  const pair = await generate(true);
  sessionStorageSafe.set(
    key,
    JSON.stringify(await crypto.subtle.exportKey('jwk', pair.privateKey)),
  );
  return pair;
}

function deviceKeys(playerId: string): Promise<DeviceKeys | null> {
  let keys = loaded.get(playerId);
  if (!keys) {
    keys = loadKeys(playerId);
    loaded.set(playerId, keys);
  }
  return keys;
}

/** This device's key pair as player `playerId`. */
export async function deviceSealKeys(playerId: string): Promise<CryptoKeyPair | null> {
  return (await deviceKeys(playerId))?.pair ?? null;
}

/** The public half as short text, for the presence ping. */
export async function devicePublicKey(playerId: string): Promise<string | null> {
  const pair = await deviceSealKeys(playerId);
  return pair ? packPublicKey(pair.publicKey) : null;
}

/** What this device signs room messages with as player `playerId` (`signMessage`). */
export async function deviceSigner(
  playerId: string,
): Promise<{ privateKey: CryptoKey; identity: DeviceIdentity } | null> {
  const keys = await deviceKeys(playerId);
  if (!keys) return null;
  const identity = {
    seal: await packPublicKey(keys.pair.publicKey),
    sign: await packPublicKey(keys.sign.publicKey),
  };
  return { privateKey: keys.sign.privateKey, identity };
}
