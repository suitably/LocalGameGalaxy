/** A hint letter chip; `used` once the guess contains it. */
export interface LetterEntry {
  id: number;
  letter: string;
  used: boolean;
}

/** Keeps the characters of `value` that the hint letters can spell (each letter once, any case). */
export function keepPoolLetters(value: string, letters: readonly string[]): string {
  const pool = letters.map((l) => l.toUpperCase());
  let kept = '';
  for (const char of value) {
    const idx = pool.indexOf(char.toUpperCase());
    if (idx !== -1) {
      kept += char;
      pool.splice(idx, 1);
    }
  }
  return kept;
}

/** The hint letters as chips; a letter the guess already uses is marked `used` (each once). */
export function hintLetterEntries(letters: readonly string[], guess: string): LetterEntry[] {
  const entries = letters.map((letter, id) => ({ id, letter: letter.toUpperCase(), used: false }));
  for (const char of guess) {
    const entry = entries.find((l) => !l.used && l.letter === char.toUpperCase());
    if (entry) entry.used = true;
  }
  return entries;
}
