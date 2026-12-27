import { describe, it, expect, vi, beforeEach } from 'vitest';

const { mockCategoriesTable, mockWordPairsTable, mockWordPairsWhere } = vi.hoisted(() => {
  const mockCategoriesTable = {
    toArray: vi.fn(),
  };

  const mockWordPairsWhere = {
    anyOf: vi.fn().mockReturnThis(),
    toArray: vi.fn(),
  };

  const mockWordPairsTable = {
    where: vi.fn(() => mockWordPairsWhere),
  };

  return { mockCategoriesTable, mockWordPairsTable, mockWordPairsWhere };
});

vi.mock('../db', () => ({
  imposterDb: {
    imposter_categories: mockCategoriesTable,
    imposter_word_pairs: mockWordPairsTable,
  },
}));

import { getImposterCategories, getWordPairsByCategories } from '../imposterRepository';

describe('Imposter Repository', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('Repository Accessors', () => {
    it('getImposterCategories calls imposter_categories.toArray', async () => {
      mockCategoriesTable.toArray.mockResolvedValueOnce([
        { id: 'c1', name: { en: 'C1', de: 'C1' } },
      ]);
      const res = await getImposterCategories();
      expect(res).toEqual([{ id: 'c1', name: { en: 'C1', de: 'C1' } }]);
      expect(mockCategoriesTable.toArray).toHaveBeenCalled();
    });

    it('getWordPairsByCategories queries indexed categoryIds', async () => {
      mockWordPairsWhere.toArray.mockResolvedValueOnce([
        { id: 1, words: { en: ['a', 'b'], de: ['a', 'b'] }, categoryIds: ['food'] },
      ]);

      const res = await getWordPairsByCategories(['food']);
      expect(mockWordPairsTable.where).toHaveBeenCalledWith('categoryIds');
      expect(mockWordPairsWhere.anyOf).toHaveBeenCalledWith(['food']);
      expect(res).toHaveLength(1);
    });
  });
});
