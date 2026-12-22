/**
 * How often a peer is answered [ID: MOD-ROOM-GAME-BLOBS-LIMIT]
 *
 * An answer is the whole content, so a peer that keeps asking must not make this device send
 * without end. An honest device repeats a request after `BLOB_RETRY_MS` at the earliest and asks
 * for one item after the other, which stays inside both limits.
 */

/** The same item for the same requester: not again within this time. */
export const BLOB_ANSWER_COOLDOWN_MS = 3000;
/** Answers to one requester within a window. */
export const BLOB_ANSWERS_PER_WINDOW = 120;
const BLOB_ANSWER_WINDOW_MS = 10_000;

export function createAnswerLimit(now: () => number = Date.now) {
  const requesters = new Map<string, { since: number; count: number; last: Map<string, number> }>();
  return (from: string, id: string): boolean => {
    const time = now();
    let seen = requesters.get(from);
    if (!seen || time - seen.since >= BLOB_ANSWER_WINDOW_MS) {
      // Made-up sender names must not pile up.
      if (requesters.size >= 100) requesters.clear();
      seen = { since: time, count: 0, last: seen?.last ?? new Map() };
      requesters.set(from, seen);
    }
    const before = seen.last.get(id);
    if (before !== undefined && time - before < BLOB_ANSWER_COOLDOWN_MS) return false;
    if (seen.count >= BLOB_ANSWERS_PER_WINDOW) return false;
    seen.count++;
    seen.last.set(id, time);
    return true;
  };
}
