import { beforeEach, describe, expect, it, vi } from 'vitest';

const getPairs = vi.fn();
vi.mock('./imposterRepository', () => ({
  getWordPairsByCategories: (ids: number[]) => getPairs(ids),
}));

import { pickWordPair } from './pickWordPair';
import type { DbCategory } from './types';

const cats = [{ id: 1 }, { id: 2 }] as unknown as DbCategory[];
const pairs = [
  { words: { de: ['Hund', 'Tier'], en: ['Dog', 'Animal'] } },
  { words: { de: ['Auto', 'Fahrzeug'], en: ['Car', 'Vehicle'] } },
];

describe('pickWordPair', () => {
  beforeEach(() => getPairs.mockReset());

  it('returns null when there are no pairs', async () => {
    getPairs.mockResolvedValue([]);
    expect(await pickWordPair(cats, 'de')).toBeNull();
  });
  it('queries by category ids and picks by the random value', async () => {
    getPairs.mockResolvedValue(pairs);
    expect(await pickWordPair(cats, 'en', () => 0)).toEqual({ word: 'Dog', hint: 'Animal' });
    expect(getPairs).toHaveBeenCalledWith([1, 2]);
    expect(await pickWordPair(cats, 'en', () => 0.99)).toEqual({ word: 'Car', hint: 'Vehicle' });
  });
  it('uses German for de-* locales and English otherwise', async () => {
    getPairs.mockResolvedValue(pairs);
    expect((await pickWordPair(cats, 'de-AT', () => 0))?.word).toBe('Hund');
    expect((await pickWordPair(cats, 'fr', () => 0))?.word).toBe('Dog');
  });
});
