/**
 * The text of a mailbox message [ID: MODULES-SYNC-ENVELOPE]
 *
 * JSON, compressed with LZString (prefix `LZ:`) where that is shorter. Encryption goes around it
 * (`roomCrypto.ts`).
 */
import LZString from 'lz-string';

const COMPRESSED = 'LZ:';

export interface MqttEnvelope<T> {
  version: number;
  channelId: string;
  senderClientId: string;
  timestamp: number;
  payload: T;
}

export function compressText(json: string): string {
  const compressed = LZString.compressToUTF16(json);
  return compressed && compressed.length < json.length ? `${COMPRESSED}${compressed}` : json;
}

/** The JSON text of a message; empty if it cannot be decompressed. */
export function decompressText(text: string): string {
  if (!text.startsWith(COMPRESSED)) return text;
  return LZString.decompressFromUTF16(text.slice(COMPRESSED.length)) || '';
}
