import { describe, expect, it } from 'vitest';
import { applyEdits, editsOf, editsOfFullCopy } from './catalogueEdits';
import { DEFAULT_CATEGORIES, DEFAULT_WORDS } from './lexicon';
import type { CategoryItem, WordItem } from './types';

const word = (id: string, synonyms: string[] = [], categoryId = 'cat_food'): WordItem => ({
  id,
  categoryId,
  word: id,
  translations: { en: { canonical: id, synonyms } },
});

const today = { categories: DEFAULT_CATEGORIES, words: DEFAULT_WORDS };
const [dog, cat, ...others] = DEFAULT_WORDS;
const space: CategoryItem = { id: 'cat_space', name: 'Space' };
const pasta = word('w_pasta');
/** The next app version: one new word and category, a new synonym for "Cat". */
const betterCat = { ...cat, translations: { en: { canonical: 'Cat', synonyms: ['Kitten'] } } };
const nextVersion = {
  categories: [...DEFAULT_CATEGORIES, space],
  words: [dog, betterCat, ...others, pasta],
};

describe('own changes and a newer lexicon', () => {
  it('stores nothing for an unchanged catalogue', () => {
    expect(editsOf(today)).toEqual({
      categories: [],
      words: [],
      deletedCategoryIds: [],
      deletedWordIds: [],
    });
  });

  it('keeps one accepted synonym and lists what the update brings', () => {
    const ownDog = { ...dog, word: 'Doggo' };
    const edits = editsOf({ ...today, words: [ownDog, cat, ...others] });
    expect(applyEdits(edits, nextVersion)).toEqual({
      categories: nextVersion.categories,
      words: [ownDog, betterCat, ...others, pasta],
    });
  });

  it('keeps own words and deleted words deleted', () => {
    const own = word('w_own');
    const edits = editsOf({ ...today, words: [cat, ...others, own] });
    const { words } = applyEdits(edits, nextVersion);
    expect(words).toEqual([betterCat, ...others, pasta, own]);
  });

  it('adds no new words to a deleted category, but keeps a word moved out of it', () => {
    const moved = { ...dog, categoryId: 'cat_nature' };
    const categories = DEFAULT_CATEGORIES.filter((c) => c.id !== 'cat_animals');
    const left = others.filter((w) => w.categoryId !== 'cat_animals');
    const edits = editsOf({ categories, words: [moved, ...left] });
    const newAnimal = word('w_owl', [], 'cat_animals');
    const result = applyEdits(edits, { ...today, words: [...DEFAULT_WORDS, newAnimal] });
    expect(result.categories).toEqual(categories);
    expect(result.words).toEqual([...left, moved]);
  });
});

describe('a full copy first read by a later app version', () => {
  it('takes missing entries as new unless they existed when copies were stored', () => {
    const copy = { ...today, words: [cat, ...others] };
    const { categories, words } = applyEdits(editsOfFullCopy(copy, nextVersion), nextVersion);
    expect(categories).toContain(space);
    expect(words).toContain(pasta);
    expect(words.map((w) => w.id)).not.toContain(dog.id);
  });
});
