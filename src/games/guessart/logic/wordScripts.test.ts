import { describe, expect, it } from 'vitest';
import { evaluateGuess } from './guessEvaluator';
import { hintLetterEntries, keepPoolLetters, limitToSlots } from './hintLetters';
import { buildWordMask, slotCharsOf } from './hintResolver';
import { applyGuess, applyHint, applyWordSelection } from './transitions';
import type { GuessArtGameRecord, GuessArtRound } from './types';

const options = { language: 'en', manualWordMode: true } as GuessArtGameRecord['options'];
const guessing = { status: 'guessing', options } as const;

/** The round after the drawer typed `word` and the guesser took `hints` hints. */
function roundWith(word: string, hints = 0): GuessArtRound {
  const empty = { guesses: [], hintLevel: 0, translations: {} } as unknown as GuessArtRound;
  let round = applyWordSelection({ status: 'selecting', options }, empty, { word }, 'en', []);
  for (let i = 0; i < hints; i += 1) {
    const hint = applyHint(guessing, round);
    if (!hint.exhausted) round = hint.round;
  }
  return round;
}

const isRight = (word: string, guess: string, hints = 0) =>
  applyGuess(guessing, roundWith(word, hints), guess, new Date(0)).correct;

describe('own words in any script (#2608)', () => {
  const words = [
    'Hund',
    'собака',
    'σκύλος',
    'πρωτεΐνη',
    'καλός καιρός',
    'كلب',
    'كَلْب',
    'כלב',
    'כֶּלֶב',
    '犬',
    'がっこう',
    '강아지',
    'हिन्दी',
    'สุนัข',
    'շուն և կատու',
    'Łódź',
    'Kapı',
    'İstanbul',
    'Smørrebrød',
  ];

  it.each(words)('%s is guessed by the same word, in any case and with every hint', (word) => {
    for (const hints of [0, 1, 2]) {
      expect(isRight(word, word, hints)).toBe(true);
      expect(isRight(word, word.toUpperCase(), hints)).toBe(true);
      expect(isRight(word, word.normalize('NFD'), hints)).toBe(true);
    }
  });

  it.each(words)('%s can be typed and tapped from the letters of the second hint', (word) => {
    const { hintLetters, wordMask } = roundWith(word, 2);
    const typed = limitToSlots(keepPoolLetters(word.normalize('NFC'), hintLetters), wordMask);
    expect(isRight(word, typed, 2)).toBe(true);

    const slots = wordMask.filter((slot) => slot === '_').length;
    const tapped = Array.from(word.normalize('NFC'))
      .flatMap(slotCharsOf)
      .filter((letter) => hintLetters.includes(letter))
      .join('');
    expect(hintLetterEntries(hintLetters, tapped).filter((l) => l.used)).toHaveLength(slots);
    expect(isRight(word, tapped, 2)).toBe(true);
  });

  it('keeps a wrong guess wrong', () => {
    expect(isRight('собака', 'кошка')).toBe(false);
    expect(isRight('собака', 'собаки')).toBe(false);
    expect(isRight('σκύλος', 'γάτα')).toBe(false);
    expect(isRight('كلب', 'قطة')).toBe(false);
    expect(isRight('犬', '猫')).toBe(false);
    // Vowel signs and voicing marks make another word.
    expect(isRight('की', 'का')).toBe(false);
    expect(isRight('かき', 'かぎ')).toBe(false);
  });

  it('forgives accents, also on letters that do not split', () => {
    expect(isRight('Łódź', 'Lodz')).toBe(true);
    expect(isRight('Smørrebrød', 'Smorrebrod')).toBe(true);
    expect(isRight('Kapı', 'Kapi')).toBe(true);
    expect(isRight('ёлка', 'елка')).toBe(true);
    expect(isRight('σκύλος', 'σκυλος')).toBe(true);
  });

  it('forgives the vowel points of Arabic and Hebrew, which writers leave out', () => {
    expect(isRight('كَلْب', 'كلب')).toBe(true);
    expect(isRight('כֶּלֶב', 'כלב')).toBe(true);
    expect(buildWordMask('كَلْب')).toEqual(['_', '_', '_']);
  });

  it('still ignores signs and emoji beside the word', () => {
    expect(isRight('Herz ❤️', 'Herz')).toBe(true);
    expect(isRight('Lego™', 'Lego')).toBe(true);
    expect(isRight('CO₂', 'co2')).toBe(true);
  });

  it('allows a typo in a long word of another script', () => {
    const word = 'велосипед';
    expect(evaluateGuess(null, word, 'веласипед')).toBe(true);
    expect(evaluateGuess(null, word, 'самолёт')).toBe(false);
  });
});
