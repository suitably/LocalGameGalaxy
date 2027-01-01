/**
 * Room messages a test can read, in the envelope of an encrypted one [ID: MODULES-SYNC-READABLE-CRYPTO]
 *
 * For tests about delivery and order. Real encryption takes real time, which fake timers do not
 * pass: `vi.mock('./roomCrypto', async (original) =>
 *   (await import('./testing/readableCrypto')).withReadableCrypto(original))`
 */
import type * as RoomCrypto from '../roomCrypto';

export const TEST_KEY = 'A'.repeat(43);

/** What is inside the envelope. */
export const readEnvelope = (wire: string) => (JSON.parse(wire) as { ct: string }).ct;

/** The wire message with `plain` inside, as somebody with `key` sends it. */
export const readableEnvelope = (plain: string, key = TEST_KEY) =>
  JSON.stringify({ v: 1, iv: key, ct: plain });

export const withReadableCrypto = async (original: () => Promise<unknown>) => ({
  ...((await original()) as typeof RoomCrypto),
  encryptPayload: readableEnvelope,
  decryptPayload: (wire: string, key: string) =>
    (JSON.parse(wire) as { iv: string }).iv === key ? readEnvelope(wire) : null,
});
