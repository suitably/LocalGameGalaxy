/** The word editor names a category in both languages, not only in German (#2441). */
// @vitest-environment happy-dom
import { act } from 'react';
import { beforeEach, expect, it } from 'vitest';
import { realTexts } from '../../../../lib/testing/deleteQuestion';
import { mountForTests } from '../../../../lib/testing/mountForTests';
import type { CategoryItem, WordItem } from '../../logic/types';
import { EMPTY_WORD_FORM } from '../../logic/wordEditing';
import { WordEditorTab } from './WordEditorTab';
import { WordFormDialog } from './WordFormDialog';
import { WordListItem } from './WordListItem';

const categories: CategoryItem[] = [
  {
    id: 'cat_animals',
    name: 'Animals',
    translations: [
      { languageCode: 'de', name: 'Tiere' },
      { languageCode: 'en', name: 'Animals' },
    ],
  },
];
const dog: WordItem = {
  id: 'w1',
  word: 'Dog',
  categoryId: 'cat_animals',
  difficulty: 1,
  translations: {
    de: { canonical: 'Hund', synonyms: [] },
    en: { canonical: 'Dog', synonyms: [] },
  },
};

const show = mountForTests();
const nothing = () => {};
const chips = () => [...document.querySelectorAll('.MuiChip-label')].map((c) => c.textContent);

beforeEach(async () => {
  await realTexts('en');
});

it('on a word of the list', async () => {
  await show(
    <WordListItem word={dog} categories={categories} onEdit={nothing} onDelete={nothing} />,
  );
  expect(chips()).toEqual(['Easy', 'Tiere / Animals']);
});

it('on a word whose category is gone: its id', async () => {
  await show(<WordListItem word={dog} categories={[]} onEdit={nothing} onDelete={nothing} />);
  expect(chips()).toEqual(['Easy', 'cat_animals']);
});

it('in the category filter', async () => {
  await show(<WordEditorTab categories={categories} words={[dog]} onChange={nothing} />);
  const filter = document.querySelector('[role="combobox"]')!;
  await act(async () => {
    filter.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, button: 0 }));
  });
  const options = [...document.querySelectorAll('[role="option"]')].map((o) => o.textContent);
  expect(options).toEqual(['All categories', 'Tiere / Animals (1)']);
});

it('in the category field of the word form', async () => {
  await show(
    <WordFormDialog
      open
      isNew
      categories={categories}
      form={{ ...EMPTY_WORD_FORM, categoryId: 'cat_animals' }}
      feedback={null}
      onChange={nothing}
      onClose={nothing}
      onSave={nothing}
    />,
  );
  expect(document.querySelector('[role="combobox"]')?.textContent).toBe('Tiere / Animals');
});
