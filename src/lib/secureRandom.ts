/**
 * Random values from the Web Crypto generator, for anything another person must not be able to
 * guess: tokens, room codes, device and player ids, push topics.
 *
 * `crypto.getRandomValues` also exists on plain-HTTP LAN pages (only `crypto.randomUUID` and
 * `crypto.subtle` need a secure context), so there is no `Math.random` fallback.
 */

const HEX = '0123456789abcdef';
/** Digits and upper-case letters, the alphabet of room and party codes. */
export const CODE_ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
/** Digits and lower-case letters, as `Number.prototype.toString(36)` produces them. */
export const BASE36_ALPHABET = '0123456789abcdefghijklmnopqrstuvwxyz';

/** `length` random bytes. Throws when the platform has no Web Crypto generator. */
export function randomBytes(length: number): Uint8Array {
  const source = globalThis.crypto;
  if (!source || typeof source.getRandomValues !== 'function') {
    throw new Error('crypto.getRandomValues is not available');
  }
  return source.getRandomValues(new Uint8Array(length));
}

/** `byteLength` random bytes as lower-case hex (twice as many characters). */
export function randomHex(byteLength: number): string {
  let out = '';
  for (const byte of randomBytes(byteLength)) out += HEX[byte >> 4] + HEX[byte & 15];
  return out;
}

/** `length` characters drawn evenly from `alphabet` (2–256 characters). */
export function randomString(length: number, alphabet: string): string {
  const size = alphabet.length;
  if (size < 2 || size > 256) throw new RangeError('alphabet must have 2 to 256 characters');
  // Bytes at or above the largest multiple of `size` are skipped, so no character is favoured.
  const limit = 256 - (256 % size);
  let out = '';
  while (out.length < length) {
    for (const byte of randomBytes(length - out.length + 8)) {
      if (byte < limit && out.length < length) out += alphabet[byte % size];
    }
  }
  return out;
}

/** A whole number from 0 up to, not including, `limit` (1 to 2^32), all equally likely. */
export function randomInt(limit: number): number {
  if (!Number.isInteger(limit) || limit < 1 || limit > 2 ** 32)
    throw new RangeError('limit must be a whole number from 1 to 2^32');
  // Values at or above the largest multiple of `limit` are drawn again, so none is favoured.
  const end = 2 ** 32 - (2 ** 32 % limit);
  for (;;) {
    const value = randomBytes(4).reduce((sum, byte) => sum * 256 + byte, 0);
    if (value < end) return value % limit;
  }
}

/**
 * Opaque short id for locally created records (players, tokens, words, request ids), e.g.
 * `tok_k3j9x2ab`. Collision-resistant enough for one device or one room, not a secret: use
 * `generateUUID()` or `randomHex` for tokens. Callers must not parse the result.
 */
export function localId(prefix?: string, length = 8): string {
  const body = randomString(length, BASE36_ALPHABET);
  return prefix ? `${prefix}_${body}` : body;
}
