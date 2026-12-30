/**
 * Which phone may use which device id [ID: LOGIC-WEBRTC-DEVICE-SECRETS] (#2190, #2214)
 *
 * The device id in `identify` is only a claim, and `roster.update` tells every phone the ids of all
 * others. The host therefore keeps two marks of the phone that first proved an id (trust on first
 * use) and turns down whoever claims the id without proving one of them:
 *
 * - The **certificate** of its connection (`partyCertificate.ts`). Over the tracker anyone who knows
 *   the party code can pose as the host, and a certificate gives such a host nothing it could use.
 * - A **secret** per party code (`partySecret`), for the party room's star, where the phone has no
 *   connection of its own to the game. Over the tracker the phone sends only its hash, so that the
 *   host knows the phone again when it changes between the two. A browser that cannot keep a
 *   certificate has to send the secret itself there.
 *
 * Neither goes into the probe that any member of the tracker swarm gets.
 */
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { randomHex } from '../../secureRandom';
import { storage, STORAGE_KEYS } from '../../storage';
import { parseFingerprint } from './connectionCertificate';

/** The host's own address in its room messages (`from`); no phone may take it as device id. */
export const HOST_DEVICE_ID = 'host';

/** Parties a phone remembers its secret for, and phones a host remembers; the oldest go first. */
export const MAX_PARTY_SECRETS = 50;
export const MAX_KNOWN_DEVICES = 500;

const SECRET = /^[0-9a-f]{32}$/;

/** The secret in an `identify` message, `undefined` for anything this app did not create. */
export const parseSecret = (value: unknown): string | undefined =>
  typeof value === 'string' && SECRET.test(value) ? value : undefined;

/** Not `crypto.subtle`, which plain-HTTP LAN pages do not have. */
export const hashSecret = (secret: string): string => bytesToHex(sha256(utf8ToBytes(secret)));

/** What a phone adds to `identify` about itself. */
export interface DeviceProof {
  secret?: string;
  /** `hashSecret` of the secret the phone keeps to itself. */
  secretHash?: string;
  /** Fingerprint of the certificate the phone always uses in this party over the tracker. */
  certificate?: string;
}

/** Phone: the proof for a host found on the tracker, which may be anybody. */
export function trackerProof(partyId: string, certificate: string | undefined): DeviceProof {
  const secret = partySecret(partyId);
  return certificate ? { secretHash: hashSecret(secret), certificate } : { secret };
}

/** Phone: the proof for the host of the party room's star. */
export const linkProof = (partyId: string, certificate: string | undefined): DeviceProof => ({
  secret: partySecret(partyId),
  certificate,
});

type PartySecret = [partyId: string, secret: string];
/** The marks of the phone a device id belongs to; at least one is set. */
type KnownDevice = [key: string, secretHash: string | null, certificate: string | null];

const isPartySecret = (value: unknown): value is PartySecret =>
  Array.isArray(value) && typeof value[0] === 'string' && parseSecret(value[1]) !== undefined;

const isMark = (value: unknown) => value === null || parseFingerprint(value) !== undefined;

/** Entries of #2190 (id and secret) do not count: their phones now prove themselves otherwise. */
const isKnownDevice = (value: unknown): value is KnownDevice =>
  Array.isArray(value) &&
  value.length === 3 &&
  typeof value[0] === 'string' &&
  value.slice(1).every(isMark);

const read = <T>(storageKey: string, isEntry: (value: unknown) => value is T): T[] =>
  storage.getValidated(storageKey, Array.isArray, []).filter(isEntry);

/** Puts `entry` last (newest) and drops the oldest beyond `max`. */
function remember<T extends [key: string, ...marks: unknown[]]>(
  storageKey: string,
  entries: T[],
  entry: T,
  max: number,
): void {
  if (entries.at(-1)?.every((field, i) => field === entry[i])) return;
  const others = entries.filter(([key]) => key !== entry[0]);
  storage.setJson(storageKey, [...others, entry].slice(-max));
}

/** Phone: this browser's secret for the host of `partyId`, made on first use. */
export function partySecret(partyId: string): string {
  const entries = read(STORAGE_KEYS.WEBRTC_PARTY_SECRETS, isPartySecret);
  const secret = entries.find(([party]) => party === partyId)?.[1] ?? randomHex(16);
  remember(STORAGE_KEYS.WEBRTC_PARTY_SECRETS, entries, [partyId, secret], MAX_PARTY_SECRETS);
  return secret;
}

/**
 * - `known`: the phone this id belongs to.
 * - `new`: nobody proved this id before, or somebody mixed marks of this phone with their own, so
 *   nothing stored for it (a role) may count.
 * - `refused`: the id belongs to another phone.
 */
export type DeviceClaim = 'known' | 'new' | 'refused';

/**
 * Host: judges a phone that claims `deviceId`, and remembers a new one. `connectedWith` is the
 * certificate its data really came from. A phone that proves nothing (an app from before #2190, a
 * TV screen) may use an id nobody proved, but is `new` every time.
 */
export function claimDevice(
  partyId: string,
  deviceId: string,
  proof: DeviceProof = {},
  connectedWith?: string,
): DeviceClaim {
  if (deviceId === HOST_DEVICE_ID) return 'refused';
  const key = `${partyId}/${deviceId}`;
  const entries = read(STORAGE_KEYS.WEBRTC_KNOWN_DEVICES, isKnownDevice);
  const [, knownHash = null, knownCertificate = null] =
    entries.find(([other]) => other === key) ?? [];

  const ownsSecret = proof.secret !== undefined;
  const ownsCertificate = proof.certificate !== undefined && proof.certificate === connectedWith;
  const secretHash = (ownsSecret ? hashSecret(proof.secret!) : proof.secretHash) ?? null;
  const certificate = proof.certificate ?? null;

  const isTaken = knownHash !== null || knownCertificate !== null;
  const isOwner =
    (ownsSecret && secretHash === knownHash) ||
    (ownsCertificate && certificate === knownCertificate);
  if (isTaken && !isOwner) return 'refused';

  if (ownsSecret || ownsCertificate) {
    const entry: KnownDevice = [key, secretHash, certificate];
    remember(STORAGE_KEYS.WEBRTC_KNOWN_DEVICES, entries, entry, MAX_KNOWN_DEVICES);
  }
  // A mark learned later is fine; one that differs was put there by somebody else
  const isSame =
    (knownHash ?? secretHash) === secretHash && (knownCertificate ?? certificate) === certificate;
  return isTaken && isSame ? 'known' : 'new';
}
