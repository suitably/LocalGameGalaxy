/**
 * Splits large data-channel messages into frames [ID: LIB-WEBRTC-QR-CHUNKING]
 *
 * A data channel message has a size limit (the template SDP announces 262144 bytes), and a room
 * state with drawings can be larger. A text up to `CHUNK_CHARS` goes out unchanged; a longer one
 * becomes frames `#<id>:<index>:<total>:<part>`. JSON never starts with `#`, so the receiver can
 * tell both apart. A data channel is ordered and reliable and a sender writes all frames of one
 * message in a row, so the receiver assembles one message at a time.
 */

/** At most 4 UTF-8 bytes per character: a frame stays far below the 262144 byte limit. */
export const CHUNK_CHARS = 16000;
/** Larger messages are refused (about 4 million characters). */
export const MAX_CHUNKS = 256;

const FRAME = /^#([a-z0-9]+):(\d+):(\d+):/;

/**
 * `text` in parts of at most `CHUNK_CHARS`. A cut never goes through a surrogate pair (an emoji):
 * the connections turn each half into U+FFFD, so the part ends one unit earlier.
 */
function splitText(text: string): string[] {
  const parts: string[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(start + CHUNK_CHARS, text.length);
    if (end < text.length && /[\uD800-\uDBFF]/.test(text[end - 1])) end -= 1;
    parts.push(text.slice(start, end));
    start = end;
  }
  return parts;
}

/** The frames to send for `text`, or null if it is too large. `id` names the message. */
export function toFrames(text: string, id: string): string[] | null {
  if (text.length <= CHUNK_CHARS && !text.startsWith('#')) return [text];
  const parts = splitText(text);
  if (parts.length > MAX_CHUNKS) return null;
  return parts.map((part, i) => `#${id}:${i}:${parts.length}:${part}`);
}

/**
 * Returns a function that takes each received text and gives back a complete message, or null
 * while frames are missing. A frame that does not continue the message in progress (wrong id,
 * index or total) drops that message; a first frame starts a new one.
 */
export function createFrameReader(): (received: string) => string | null {
  let current: { id: string; total: number; parts: string[] } | null = null;
  return (received) => {
    const match = FRAME.exec(received);
    if (!match) {
      current = null;
      return received.startsWith('#') ? null : received;
    }
    const [header, id, indexText, totalText] = match;
    const index = Number(indexText);
    const total = Number(totalText);
    if (total < 1 || total > MAX_CHUNKS || index >= total) {
      current = null;
      return null;
    }
    if (index === 0) current = { id, total, parts: [] };
    if (
      !current ||
      current.id !== id ||
      current.total !== total ||
      current.parts.length !== index
    ) {
      current = null;
      return null;
    }
    current.parts.push(received.slice(header.length));
    if (current.parts.length < total) return null;
    const text = current.parts.join('');
    current = null;
    return text;
  };
}
