/**
 * Which word belongs to which day [ID: WORDLE-DAILY-WORD]
 */

const EPOCH = Date.UTC(2026, 0, 1);
const DAY_MS = 86_400_000;
const SEED = 0x5eed;

/** Small seeded generator (mulberry32): every device has to get the same order. */
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Every word once, in a mixed order, before any word comes back. */
export function dailyWord(words: readonly string[], dateStr: string): string {
  const order = [...words];
  const random = seededRandom(SEED);
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const day = Math.round((Date.parse(`${dateStr}T00:00:00Z`) - EPOCH) / DAY_MS);
  return order[((day % order.length) + order.length) % order.length];
}

/** The selection before the day order; only for puzzles saved without their word. */
export function legacyDailyWord(words: readonly string[], dateStr: string): string {
  let hash = 0;
  for (let i = 0; i < dateStr.length; i++) {
    hash = (hash << 5) - hash + dateStr.charCodeAt(i);
    hash |= 0;
  }
  return words[Math.abs(hash) % words.length];
}
