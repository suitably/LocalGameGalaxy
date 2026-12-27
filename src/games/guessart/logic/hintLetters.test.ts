import { describe, expect, it } from 'vitest';
import { evaluateGuess } from './guessEvaluator';
import { fillSlots, hintLetterEntries, keepPoolLetters, limitToSlots } from './hintLetters';
import { resolveHintArtifacts } from './hintResolver';
import { DEFAULT_WORDS } from './lexicon';

describe('keepPoolLetters', () => {
  it('keeps only characters the pool can spell, each pool letter once', () => {
    expect(keepPoolLetters('Haus', ['h', 'a', 'u', 's'])).toBe('Haus');
    expect(keepPoolLetters('Hxaa', ['H', 'A', 'U'])).toBe('Ha');
    expect(keepPoolLetters('', ['A'])).toBe('');
  });

  it('spells ß with two S', () => {
    expect(keepPoolLetters('Fuß', ['F', 'U', 'S', 'S'])).toBe('Fuß');
    expect(keepPoolLetters('Fuß', ['F', 'U', 'S'])).toBe('Fu');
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

describe('slots of a word with gaps', () => {
  const mask = ['_', '_', '_', ' ', '_', '_'];

  it('puts the letters around the gap, with or without a typed separator', () => {
    const letters = (guess: string) =>
      fillSlots(mask, guess).map((s) => (s && s !== 'gap' ? `${s.letter}${s.index}` : s));
    expect(letters('icecr')).toEqual(['I0', 'C1', 'E2', 'gap', 'C3', 'R4']);
    expect(letters('ice c')).toEqual(['I0', 'C1', 'E2', 'gap', 'C4', null]);
    expect(letters('iß')).toEqual(['I0', 'S1', 'S1', 'gap', null, null]);
  });

  it('limits the guess to the letter slots, separators not counted', () => {
    expect(limitToSlots('icecream', mask)).toBe('icecr');
    expect(limitToSlots('ice cream', mask)).toBe('ice cr');
    expect(limitToSlots('ice', mask)).toBe('ice');
    expect(limitToSlots('iceß', mask)).toBe('iceß');
    expect(limitToSlots('icecß', mask)).toBe('icec');
  });
});

describe('every word can be guessed with the letters of the second hint (#1786)', () => {
  const own = ['Eiffel Tower', 'T-Shirt', 'Fußball', "Rock 'n' Roll", 'Café', '7-Up', 'Mu\u0308ll'];
  const words = DEFAULT_WORDS.flatMap((w) =>
    Object.values(w.translations ?? {}).map((entry) => entry.canonical),
  );

  it.each([...new Set([...own, ...words])])('%s', (word) => {
    const translations = { en: { canonical: word, synonyms: [] } };
    const { mask, letters } = resolveHintArtifacts(translations, 'en')!;
    const typed = limitToSlots(keepPoolLetters(word.normalize('NFC'), letters), mask);
    expect(evaluateGuess(translations, word, typed, { exactOnly: true })).toBe(true);
    expect(fillSlots(mask, typed)).not.toContain(null);
  });
});
