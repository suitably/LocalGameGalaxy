import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { imposterDb } from '../db';
import { seedImposterDatabase } from '../dbSeeder';
import { replaceSeedData } from '../imposterRepository';
import { CATEGORIES } from '../wordPairCategories';
import { WORD_PAIRS } from '../wordPairs';

const category = { id: 'general', name: { en: 'General', de: 'Allgemein' } };
const pair = (word: string) => ({
  words: { en: [word, 'x'] as [string, string], de: [word, 'x'] as [string, string] },
  categoryIds: ['general'],
});
const storedWords = async () =>
  (await imposterDb.imposter_word_pairs.toArray()).map((p) => p.words.en[0]);

afterEach(async () => {
  await Promise.all(imposterDb.tables.map((table) => table.clear()));
  vi.resetModules();
});

describe('Imposter seed data', () => {
  it('fills an empty database with the bundled lists', async () => {
    await seedImposterDatabase();
    expect(await imposterDb.imposter_categories.count()).toBe(CATEGORIES.length);
    expect(await imposterDb.imposter_word_pairs.count()).toBe(WORD_PAIRS.length);
  });

  it('reports a failed seed and tries again on the next call', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.resetModules(); // a seeder that has not run yet
    const { imposterDb: db } = await import('../db');
    const { seedImposterDatabase: seed } = await import('../dbSeeder');
    const transaction = vi.spyOn(db, 'transaction').mockImplementationOnce(() => {
      throw new Error('blocked');
    });
    await expect(seed()).rejects.toThrow('blocked');
    transaction.mockRestore();
    await seed();
    expect(await db.imposter_word_pairs.count()).toBe(WORD_PAIRS.length);
  });

  it('replaces the data when the revision changes and keeps it otherwise', async () => {
    await replaceSeedData('a', [category], [pair('old'), pair('kept')]);
    await replaceSeedData('a', [category], [pair('ignored')]);
    expect(await storedWords()).toEqual(['old', 'kept']);
    await replaceSeedData('b', [category], [pair('new')]);
    expect(await storedWords()).toEqual(['new']);
  });

  it('stores every pair once when two tabs seed at the same moment', async () => {
    await Promise.all([1, 2].map(() => replaceSeedData('a', [category], [pair('once')])));
    expect(await storedWords()).toEqual(['once']);
  });
});

describe('Imposter word pairs', () => {
  it('has two words in both languages and known categories for every pair', () => {
    const known = new Set<string>(CATEGORIES.map((c) => c.id));
    for (const { words, categoryIds } of WORD_PAIRS) {
      expect([...words.en, ...words.de].filter(Boolean)).toHaveLength(4);
      expect(categoryIds.length).toBeGreaterThan(0);
      expect(categoryIds.filter((id) => !known.has(id))).toEqual([]);
    }
  });
});
