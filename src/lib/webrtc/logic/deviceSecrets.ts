/**
 * Which phone may use which device id [ID: LOGIC-WEBRTC-DEVICE-SECRETS] (#2190)
 *
 * The device id in `identify` is only a claim, and `roster.update` tells every phone the ids of all
 * others. A phone therefore proves its id with a secret that only it and the host of this party
 * know: it makes one per party code (`partySecret`) and sends it in `identify`, never in the probe
 * that any member of the tracker swarm gets. The host keeps the first secret it hears for an id
 * (trust on first use) and turns down whoever claims the id without it.
 *
 * Stored as it is, not hashed: the secret opens nothing but this host, whose storage holds the
 * roles themselves, and a page on a plain-HTTP LAN address has no `crypto.subtle`.
 */
import { randomHex } from '../../secureRandom';
import { storage, STORAGE_KEYS } from '../../storage';

/** The host's own address in its room messages (`from`); no phone may take it as device id. */
export const HOST_DEVICE_ID = 'host';

/** Parties a phone remembers its secret for, and phones a host remembers; the oldest go first. */
export const MAX_PARTY_SECRETS = 50;
export const MAX_KNOWN_DEVICES = 500;

const SECRET = /^[0-9a-f]{32}$/;

/** The secret in an `identify` message, `undefined` for anything this app did not create. */
export const parseSecret = (value: unknown): string | undefined =>
  typeof value === 'string' && SECRET.test(value) ? value : undefined;

type Entry = [key: string, secret: string];

const isEntry = (value: unknown): value is Entry =>
  Array.isArray(value) && typeof value[0] === 'string' && parseSecret(value[1]) !== undefined;

const read = (storageKey: string): Entry[] =>
  storage.getValidated(storageKey, Array.isArray, []).filter(isEntry);

/** Puts `entry` last (newest) and drops the oldest beyond `max`. */
function remember(storageKey: string, entries: Entry[], [key, secret]: Entry, max: number): void {
  const newest = entries.at(-1);
  if (newest?.[0] === key && newest[1] === secret) return;
  const others = entries.filter(([other]) => other !== key);
  storage.setJson(storageKey, [...others, [key, secret]].slice(-max));
}

/** Phone: this browser's secret for the host of `partyId`, made on first use. */
export function partySecret(partyId: string): string {
  const entries = read(STORAGE_KEYS.WEBRTC_PARTY_SECRETS);
  const secret = entries.find(([party]) => party === partyId)?.[1] ?? randomHex(16);
  remember(STORAGE_KEYS.WEBRTC_PARTY_SECRETS, entries, [partyId, secret], MAX_PARTY_SECRETS);
  return secret;
}

/**
 * - `known`: the phone this id belongs to.
 * - `new`: nobody proved this id before, so nothing stored for it (a role) may count.
 * - `refused`: the id belongs to another phone.
 */
export type DeviceClaim = 'known' | 'new' | 'refused';

/**
 * Host: judges a phone that claims `deviceId`, and remembers a new one. A phone without a secret
 * (an app from before #2190, a TV screen) may use an id nobody proved, but is `new` every time.
 */
export function claimDevice(partyId: string, deviceId: string, secret?: string): DeviceClaim {
  if (deviceId === HOST_DEVICE_ID) return 'refused';
  const key = `${partyId}/${deviceId}`;
  const entries = read(STORAGE_KEYS.WEBRTC_KNOWN_DEVICES);
  const known = entries.find(([other]) => other === key)?.[1];
  if (known !== undefined && known !== secret) return 'refused';
  if (secret)
    remember(STORAGE_KEYS.WEBRTC_KNOWN_DEVICES, entries, [key, secret], MAX_KNOWN_DEVICES);
  return known === undefined ? 'new' : 'known';
}
