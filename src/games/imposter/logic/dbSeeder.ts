import { replaceSeedData } from './imposterRepository';
import { WORD_PAIRS } from './wordPairs';
import { CATEGORIES } from './wordPairCategories';

/** Hash of the bundled lists (djb2), so every change to them reaches devices that are already seeded. */
export function seedRevision(data: unknown): string {
  let hash = 5381;
  for (const char of JSON.stringify(data)) {
    hash = (Math.imul(hash, 33) ^ char.charCodeAt(0)) | 0;
  }
  return (hash >>> 0).toString(36);
}

let seedPromise: Promise<void> | null = null;

/**
 * Seeds the Imposter game database with the bundled categories and word pairs, and replaces them
 * when the bundled lists have changed since the last seed.
 */
export async function seedImposterDatabase(): Promise<void> {
  if (seedPromise) {
    return seedPromise;
  }

  seedPromise = (async () => {
    try {
      await replaceSeedData(seedRevision([CATEGORIES, WORD_PAIRS]), CATEGORIES, WORD_PAIRS);
    } catch (error) {
      console.error('[Imposter] Failed to seed database:', error);
      seedPromise = null;
      throw error;
    }
  })();

  return seedPromise;
}
