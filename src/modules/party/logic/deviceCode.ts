/**
 * What two people compare to see that a device is who it says [ID: LOGIC-PARTY-DEVICE-CODE] (#1228)
 *
 * Ten letters, e.g. `K7PM4-QXA9T`: 50 bits of a slow hash over room, player and public key. Public
 * keys are no secret and last for years, so somebody could search for a key with the code of
 * another one. The slow hash makes each try expensive, and room and player in the salt make a
 * search for one of them worthless for the next.
 */
/** No 0/O and 1/I: the code is read out loud. */
const LETTERS = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const CODE_LENGTH = 10;
/** A few tenths of a second on a phone, once per code. */
const ITERATIONS = 300_000;

const codes = new Map<string, Promise<string | null>>();

async function compute(roomId: string, playerId: string, key: string): Promise<string> {
  const bytes = (text: string) => new TextEncoder().encode(text);
  const secret = await crypto.subtle.importKey('raw', bytes(key), 'PBKDF2', false, ['deriveBits']);
  const salt = bytes(JSON.stringify(['nexumia-device-code', roomId, playerId]));
  const hash = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONS },
    secret,
    128,
  );
  // 256 is a multiple of 32, so every letter is equally likely.
  const letters = [...new Uint8Array(hash)].slice(0, CODE_LENGTH).map((b) => LETTERS[b % 32]);
  return `${letters.slice(0, 5).join('')}-${letters.slice(5).join('')}`;
}

/** The code of the device with the public `key` as player `playerId`; `null` without WebCrypto. */
export function deviceCode(roomId: string, playerId: string, key: string): Promise<string | null> {
  const id = JSON.stringify([roomId, playerId, key]);
  let code = codes.get(id);
  if (!code) {
    code = compute(roomId, playerId, key).catch(() => null);
    codes.set(id, code);
  }
  return code;
}
