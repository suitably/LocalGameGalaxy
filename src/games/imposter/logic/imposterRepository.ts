import { imposterDb } from './db';
import type { DbCategory, DbWordPair } from './types';

export const getImposterCategories = async (): Promise<DbCategory[]> => {
  return imposterDb.imposter_categories.toArray();
};

export const getWordPairsByCategories = async (categoryIds: string[]): Promise<DbWordPair[]> => {
  return imposterDb.imposter_word_pairs
    .where('categoryIds')
    .anyOf(categoryIds)
    .toArray() as Promise<DbWordPair[]>;
};

const SEED_REVISION_KEY = 'seedRevision';

/**
 * Makes the stores hold exactly the bundled data of this revision. They contain no user data, so an
 * outdated catalogue is cleared and written again. One transaction: two tabs cannot seed twice.
 */
export const replaceSeedData = async (
  revision: string,
  categories: DbCategory[],
  pairs: DbWordPair[],
): Promise<void> => {
  const { imposter_categories, imposter_word_pairs, imposter_meta } = imposterDb;
  await imposterDb.transaction(
    'rw',
    imposter_categories,
    imposter_word_pairs,
    imposter_meta,
    async () => {
      const stored = await imposter_meta.get(SEED_REVISION_KEY);
      if (stored?.value === revision && (await imposter_word_pairs.count()) > 0) return;
      await imposter_categories.clear();
      await imposter_word_pairs.clear();
      await imposter_categories.bulkPut(categories);
      await imposter_word_pairs.bulkAdd(pairs);
      await imposter_meta.put({ key: SEED_REVISION_KEY, value: revision });
    },
  );
};
