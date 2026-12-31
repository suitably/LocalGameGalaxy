/** A screen reader says what each dropdown of the word editor is for (#2432). */
// @vitest-environment happy-dom
import { expect, it } from 'vitest';
import { realTexts } from '../../../../lib/testing/deleteQuestion';
import { dropdownNames } from '../../../../lib/testing/dropdownNames';
import { mountForTests } from '../../../../lib/testing/mountForTests';
import { EMPTY_WORD_FORM } from '../../logic/wordEditing';
import { WordEditorTab } from './WordEditorTab';
import { WordFormDialog } from './WordFormDialog';

const show = mountForTests();
const nothing = () => {};

it.each([
  ['en', 'Category'],
  ['de', 'Kategorie'],
] as const)('category filter (%s)', async (lng, name) => {
  await realTexts(lng);
  await show(<WordEditorTab categories={[]} words={[]} onChange={nothing} />);
  expect(dropdownNames()).toEqual([name]);
});

it('category and difficulty of a word', async () => {
  await realTexts('en');
  await show(
    <WordFormDialog
      open
      isNew
      categories={[]}
      form={EMPTY_WORD_FORM}
      feedback={null}
      onChange={nothing}
      onClose={nothing}
      onSave={nothing}
    />,
  );
  expect(dropdownNames()).toEqual(['Category', 'Difficulty']);
});
