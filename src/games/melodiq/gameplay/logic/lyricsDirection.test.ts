import { describe, expect, it } from 'vitest';
import { lineDirection, syllableDisplay } from './lyricsDirection';

const line = (...syllables: string[]) => syllables.map((text) => ({ text }));

describe('lineDirection', () => {
  it.each([
    ['Hebrew', line('ירו', 'שלים ', 'של ', 'זהב')],
    ['Arabic', line('حبي', 'بي')],
    ['Arabic with vowel marks', line('حَبِي', 'بِي')],
    ['Hebrew after a sign, a number and an empty syllable', line('~', '', '"3 ', 'שלום')],
    ['Hebrew with a word in English', line('אני ', 'rock')],
  ])('is right to left for %s', (_name, notes) => {
    expect(lineDirection(notes)).toBe('rtl');
  });

  it.each([
    ['English', line('Hel', 'lo')],
    ['Japanese', line('さく', 'ら')],
    ['Cyrillic', line('При', 'вет')],
    ['an English line with a word in Hebrew', line('Ba', 'by ', 'שלום')],
    ['a line without letters', line('~', ' ', '1')],
    ['an empty line', line()],
  ])('is left to right for %s', (_name, notes) => {
    expect(lineDirection(notes)).toBe('ltr');
  });
});

describe('syllableDisplay', () => {
  it('is inline text as soon as one letter is written from right to left', () => {
    expect(syllableDisplay(line('של', 'ום'))).toBe('inline');
    expect(syllableDisplay(line('Ba', 'by ', 'שלום'))).toBe('inline');
  });

  it('stays a box per syllable in every other line', () => {
    expect(syllableDisplay(line('Hel', 'lo'))).toBe('inline-block');
    expect(syllableDisplay(line('さく', 'ら', ' 1'))).toBe('inline-block');
    expect(syllableDisplay(line())).toBe('inline-block');
  });
});
