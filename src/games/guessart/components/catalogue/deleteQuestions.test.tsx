/** The questions before a word or category is deleted say which one (#2203). */
// @vitest-environment happy-dom
import { beforeEach, expect, it, vi } from 'vitest';
import { openQuestion, pressNamed, realTexts } from '../../../../lib/testing/deleteQuestion';
import { mountForTests } from '../../../../lib/testing/mountForTests';
import type { CategoryItem, WordItem } from '../../logic/types';
import { CategoryEditorTab } from './CategoryEditorTab';
import { WordEditorTab } from './WordEditorTab';

const show = mountForTests();
const category = (id: string, de: string, en: string): CategoryItem => ({
  id,
  name: en,
  translations: [
    { languageCode: 'de', name: de },
    { languageCode: 'en', name: en },
  ],
});
const word = (id: string, categoryId: string, de: string, en: string): WordItem => ({
  id,
  categoryId,
  word: en,
  translations: { de: { canonical: de, synonyms: [] }, en: { canonical: en, synonyms: [] } },
});
const categories = [
  category('animals', 'Tiere', 'Animals'),
  category('places', 'Orte', 'Places'),
  category('sport', 'Sport', 'Sport'),
];
const words = [
  word('w1', 'animals', 'Hund', 'Dog'),
  word('w2', 'animals', 'Katze', 'Cat'),
  word('w3', 'places', 'Haus', 'House'),
];
const onChange = vi.fn();
beforeEach(() => onChange.mockClear());

it.each([
  ['en', 'Delete word?', '"Katze / Cat" will be deleted.', ['Cancel', 'Delete']],
  ['de', 'Wort löschen?', '„Katze / Cat“ wird gelöscht.', ['Abbrechen', 'Löschen']],
] as const)('names the word (%s)', async (lng, title, text, buttons) => {
  await realTexts(lng);
  await show(<WordEditorTab categories={categories} words={words} onChange={onChange} />);
  await pressNamed(buttons[1], 1);
  expect(openQuestion()).toEqual({ title, text, buttons });
  await pressNamed(buttons[1], 3);
  expect(onChange).toHaveBeenCalledExactlyOnceWith([words[0], words[2]]);
});

it.each([
  ['en', 0, 'Delete category?', '"Tiere / Animals" and the 2 words in it will be deleted.'],
  ['en', 1, 'Delete category?', '"Orte / Places" and the 1 word in it will be deleted.'],
  ['en', 2, 'Delete category?', '"Sport" will be deleted.'],
  ['de', 0, 'Kategorie löschen?', '„Tiere / Animals“ und 2 Wörter darin werden gelöscht.'],
  ['de', 1, 'Kategorie löschen?', '„Orte / Places“ und 1 Wort darin werden gelöscht.'],
] as const)('names the category (%s, row %i)', async (lng, row, title, text) => {
  await realTexts(lng);
  await show(<CategoryEditorTab categories={categories} words={words} onChange={onChange} />);
  await pressNamed(lng === 'en' ? 'Delete' : 'Löschen', row);
  expect(openQuestion()).toMatchObject({ title, text });
});

it('keeps the text while the question fades out', async () => {
  await realTexts('en');
  const tab = (cats: CategoryItem[], left: WordItem[]) => (
    <CategoryEditorTab categories={cats} words={left} onChange={onChange} />
  );
  await show(tab(categories, words));
  await pressNamed('Delete', 0);
  const asked = openQuestion().text;
  await pressNamed('Delete', 3);
  await show(tab(categories.slice(1), words.slice(2)));
  expect(openQuestion().text).toBe(asked);
});
