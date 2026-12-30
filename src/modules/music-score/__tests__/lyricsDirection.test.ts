import { describe, expect, it } from 'vitest';
import { lineDirection, syllableDisplay, visualRuns } from '../lyricsDirection';

const line = (...syllables: string[]) => syllables.map((text) => ({ text }));

describe('lineDirection', () => {
  it.each([
    ['Hebrew', line('ירו', 'שלים ', 'של ', 'זהב')],
    ['Arabic', line('حبي', 'بي')],
    ['Arabic with vowel marks', line('حَبِي', 'بِي')],
    ['Hebrew after a sign, a number and an empty syllable', line('~', '', '"3 ', 'שלום')],
    ['Arabic after its stretching sign', line('ـ', 'حب')],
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

describe('visualRuns', () => {
  /** The runs from left to right, `<` in front of one that is read from right to left. */
  const seen = (text: string, base: 'ltr' | 'rtl') =>
    visualRuns(text, base).map((r) => (r.dir === 'rtl' ? '<' : '') + text.slice(r.start, r.end));

  it.each<[string, string, 'ltr' | 'rtl', string[]]>([
    ['an English line', 'Hello, world 3! ', 'ltr', ['Hello, world 3! ']],
    ['a Hebrew line', 'ירושלים של זהב ', 'rtl', ['<ירושלים של זהב ']],
    ['an Arabic line with vowel marks', 'حَبِيبِي، يا ', 'rtl', ['<حَبِيبِي، يا ']],
    [
      'a Hebrew line with an English quote',
      'שיר rock and roll יפה',
      'rtl',
      ['< יפה', 'rock and roll', '<שיר '],
    ],
    ['an English line with a Hebrew quote', 'say שלום לך now', 'ltr', ['say ', '<שלום לך', ' now']],
    ['a number in a Hebrew line', 'בן 3.5 שנים', 'rtl', ['< שנים', '3.5', '<בן ']],
    [
      'a number after a Hebrew quote',
      'say שלום 24/7 now',
      'ltr',
      ['say ', '24/7', '<שלום ', ' now'],
    ],
    ['a sign at the end', 'אני rock!', 'rtl', ['<!', 'rock', '<אני ']],
    [
      'brackets in an English quote',
      'אני rock (yeah) יפה',
      'rtl',
      ['< יפה', 'rock (yeah)', '<אני '],
    ],
    ['brackets in a Hebrew quote', 'say שלום (לך) now', 'ltr', ['say ', '<שלום (לך)', ' now']],
    ['English in brackets after Hebrew', 'אני (yeah)', 'rtl', ['<)', 'yeah', '<אני (']],
    ['a bracket that never closes', 'אני rock (yeah', 'rtl', ['rock (yeah', '<אני ']],
    ['a line of signs', '~ ', 'ltr', ['~ ']],
    ['an empty line', '', 'ltr', []],
  ])('orders %s', (_name, text, base, runs) => {
    expect(seen(text, base)).toEqual(runs);
  });
});
