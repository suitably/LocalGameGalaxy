import { isGuessChar, slotCharsOf } from './hintResolver';

/** A hint letter chip; `used` once the guess contains it. */
export interface LetterEntry {
  id: number;
  letter: string;
  used: boolean;
}

/** Keeps the characters of `value` that the hint letters can spell (each letter once, any case). */
export function keepPoolLetters(value: string, letters: readonly string[]): string {
  let pool = letters.map((l) => l.toUpperCase());
  let kept = '';
  for (const char of value) {
    const rest = [...pool];
    const spelled = slotCharsOf(char).every((letter) => {
      const idx = rest.indexOf(letter);
      if (idx !== -1) rest.splice(idx, 1);
      return idx !== -1;
    });
    if (spelled) {
      kept += char;
      pool = rest;
    }
  }
  return kept;
}

/** The hint letters as chips; a letter the guess already uses is marked `used` (each once). */
export function hintLetterEntries(letters: readonly string[], guess: string): LetterEntry[] {
  const entries = letters.map((letter, id) => ({ id, letter: letter.toUpperCase(), used: false }));
  for (const letter of Array.from(guess).flatMap(slotCharsOf)) {
    const entry = entries.find((l) => !l.used && l.letter === letter);
    if (entry) entry.used = true;
  }
  return entries;
}

/** A guessed letter in its slot; `index` is the position of its character in the guess. */
export interface SlotLetter {
  letter: string;
  index: number;
}

const slotLettersOf = (guess: string): SlotLetter[] => {
  let index = 0;
  return Array.from(guess).flatMap((char) => {
    const at = index;
    index += char.length;
    return isGuessChar(char) ? slotCharsOf(char).map((letter) => ({ letter, index: at })) : [];
  });
};

/** What each slot of `mask` shows: `gap`, the guessed letter, or `null` while it is empty. */
export function fillSlots(mask: readonly string[], guess: string): (SlotLetter | 'gap' | null)[] {
  const letters = slotLettersOf(guess);
  return mask.map((slot) => (slot === ' ' ? 'gap' : (letters.shift() ?? null)));
}

/** `value` up to the last letter that still has a slot in `mask`; separators need none. */
export function limitToSlots(value: string, mask: readonly string[]): string {
  const extra = slotLettersOf(value)[mask.filter((slot) => slot !== ' ').length];
  return extra ? value.slice(0, extra.index) : value;
}
