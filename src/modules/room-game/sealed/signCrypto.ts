/**
 * Signed room messages [ID: MODULE-ROOM-SIGN-CRYPTO] (ADR-0017)
 *
 * A message to everybody in a room carries `proof`: who says it, that device's public keys, a
 * counter and an ECDSA (P-256) signature over all of it. `openProof` only checks that the message
 * was signed with the key it names. Whether that key belongs to player `by` is the key book's word
 * (`modules/party/logic/partyDeviceKeys.ts`), and whether `at` is new is the receiver's.
 */
import { fromBase64Url, toBase64Url } from '../../sync';
import { isPackedPublicKey, unpackPublicKey } from './sealCrypto';

/** The public keys of one device as short text (`packPublicKey`). */
export interface DeviceIdentity {
  /** The device key (ECDH): the one a device is known by. */
  seal: string;
  /** The signing key (ECDSA) that belongs to it. */
  sign: string;
}

export interface MessageProof extends DeviceIdentity {
  /** Player id of the sender. */
  by: string;
  /** Counter of this device for this kind of message (`nextCount`). */
  at: number;
  sig: string;
}

export type Signed<T> = T & { proof: MessageProof };

const ECDSA: EcKeyGenParams = { name: 'ECDSA', namedCurve: 'P-256' };
const SIGNATURE: EcdsaParams = { name: 'ECDSA', hash: 'SHA-256' };
/** 64 bytes. */
const SIGNATURE_TEXT = /^[A-Za-z0-9_-]{86}$/;
const LABEL = 'nexumia-room-message-1';

export async function generateSignKeyPair(extractable = false): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey(ECDSA, extractable, ['sign', 'verify']);
}

/** The pair of an exported private signing key. */
export async function importSignKeyPair(jwk: JsonWebKey): Promise<CryptoKeyPair> {
  const { kty, crv, x, y } = jwk;
  const load = (key: JsonWebKey, extractable: boolean, uses: KeyUsage[]) =>
    crypto.subtle.importKey('jwk', key, ECDSA, extractable, uses);
  const privateKey = await load({ ...jwk, key_ops: ['sign'] }, false, ['sign']);
  return { privateKey, publicKey: await load({ kty, crv, x, y }, true, ['verify']) };
}

/** The next value of a counter that follows the clock but never repeats or goes back. */
export const nextCount = (last: number, now: number): number => Math.max(last + 1, now);

/**
 * JSON with sorted keys, so sender and receiver sign and check the same text. `undefined` fields
 * are left out as `JSON.stringify` does: a BroadcastChannel keeps them, a broker does not.
 */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (typeof value !== 'object' || value === null) return JSON.stringify(value) ?? 'null';
  const fields = Object.entries(value)
    .filter(([, field]) => field !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([name, field]) => `${JSON.stringify(name)}:${canonicalJson(field)}`);
  return `{${fields.join(',')}}`;
}

/** What is signed: `scope` keeps a message of one protocol from counting in another. */
const signedBytes = (scope: string, message: object, proof: Omit<MessageProof, 'sig'>) =>
  new TextEncoder().encode(canonicalJson([LABEL, scope, proof, message]));

export async function signMessage<T extends object>(
  scope: string,
  message: T,
  privateKey: CryptoKey,
  sender: Omit<MessageProof, 'sig'>,
): Promise<Signed<T>> {
  const { by, seal, sign, at } = sender;
  const proof = { by, seal, sign, at };
  const bytes = signedBytes(scope, message, proof);
  const sig = await crypto.subtle.sign(SIGNATURE, privateKey, bytes);
  return { ...message, proof: { ...proof, sig: toBase64Url(new Uint8Array(sig)) } };
}

const isProof = (value: unknown): value is MessageProof => {
  if (typeof value !== 'object' || value === null) return false;
  const { by, seal, sign, at, sig } = value as Record<string, unknown>;
  return (
    typeof by === 'string' &&
    by.length > 0 &&
    isPackedPublicKey(seal) &&
    isPackedPublicKey(sign) &&
    Number.isSafeInteger(at) &&
    typeof sig === 'string' &&
    SIGNATURE_TEXT.test(sig)
  );
};

/** Whether a message claims to be signed at all; an app from before ADR-0017 sends none. */
export const hasProof = (message: object): boolean =>
  (message as { proof?: unknown }).proof !== undefined;

/** The message's proof if the key it names has signed exactly this message, else `null`. */
export async function openProof(scope: string, message: object): Promise<MessageProof | null> {
  const { proof, ...content } = message as { proof?: unknown };
  if (!isProof(proof)) return null;
  const { by, seal, sign, at, sig } = proof;
  try {
    const key = await crypto.subtle.importKey('jwk', unpackPublicKey(sign), ECDSA, false, [
      'verify',
    ]);
    const bytes = signedBytes(scope, content, { by, seal, sign, at });
    const good = await crypto.subtle.verify(SIGNATURE, key, fromBase64Url(sig), bytes);
    return good ? { by, seal, sign, at, sig } : null;
  } catch {
    // Not a point on the curve.
    return null;
  }
}
