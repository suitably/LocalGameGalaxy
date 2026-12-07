import { describe, expect, it } from 'vitest';
import { hintLetterEntries, keepPoolLetters } from './hintLetters';

describe('keepPoolLetters', () => {
  it('keeps only characters the pool can spell, each pool letter once', () => {
    expect(keepPoolLetters('Haus', ['h', 'a', 'u', 's'])).toBe('Haus');
    expect(keepPoolLetters('Hxaa', ['H', 'A', 'U'])).toBe('Ha');
    expect(keepPoolLetters('', ['A'])).toBe('');
  });
});

describe('hintLetterEntries', () => {
  it('upper-cases the letters and marks those the guess uses', () => {
    expect(hintLetterEntries(['a', 'b', 'a'], 'Ba')).toEqual([
      { id: 0, letter: 'A', used: true },
      { id: 1, letter: 'B', used: true },
      { id: 2, letter: 'A', used: false },
    ]);
  });

  it('marks nothing for an empty guess', () => {
    expect(hintLetterEntries(['x'], '').map((l) => l.used)).toEqual([false]);
  });
});
