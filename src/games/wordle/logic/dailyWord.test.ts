import { describe, expect, it } from 'vitest';
import { dailyWord, legacyDailyWord } from './dailyWord';
import { ENGLISH_TARGET_WORDS, GERMAN_TARGET_WORDS } from './wordLists';

const days = (count: number) =>
  Array.from({ length: count }, (_, i) =>
    new Date(Date.UTC(2026, 11, 1 + i)).toISOString().slice(0, 10),
  );

describe.each([
  ['de', GERMAN_TARGET_WORDS],
  ['en', ENGLISH_TARGET_WORDS],
])('daily word (%s)', (_lang, words) => {
  const picked = days(words.length * 2).map((d) => dailyWord(words, d));

  it('uses every word once before one comes back', () => {
    expect(new Set(picked.slice(0, words.length)).size).toBe(words.length);
    expect(picked.slice(words.length)).toEqual(picked.slice(0, words.length));
  });

  it('does not follow the list', () => {
    const inOrder = picked.filter(
      (word, i) => i > 0 && words.indexOf(word) === words.indexOf(picked[i - 1]) + 1,
    );
    expect(inOrder.length).toBeLessThan(words.length / 10);
  });
});

it('keeps the old selection for puzzles saved without their word', () => {
  expect(legacyDailyWord(GERMAN_TARGET_WORDS, '2026-12-28')).toBe('KATER');
});
