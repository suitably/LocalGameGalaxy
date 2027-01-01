// @vitest-environment happy-dom
import { beforeEach, expect, it } from 'vitest';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { bestTogether, keepBestTogether } from './togetherBest';

beforeEach(() => localStorage.clear());

it('keeps the most songs per playlist', () => {
  expect(bestTogether('one')).toBe(0);
  keepBestTogether('one', 7);
  keepBestTogether('one', 4);
  keepBestTogether('two', 5);
  expect(bestTogether('one')).toBe(7);
  expect(bestTogether('two')).toBe(5);
});

it('starts over when the stored value is damaged', () => {
  for (const damaged of ['{', 'null', '[3]', '{"one":"7"}']) {
    storage.set(STORAGE_KEYS.TUNETRACE_TOGETHER_BEST, damaged);
    expect(bestTogether('one')).toBe(0);
    keepBestTogether('one', 3);
    expect(bestTogether('one')).toBe(3);
  }
});
