import { useMemo, useState } from 'react';
import type { GuessArtRound } from '../logic/types';
import { hintLetterEntries, keepPoolLetters } from '../logic/hintLetters';

const NO_LETTERS: string[] = [];

/**
 * The guess and the hints shown with it. Hint stage and letters come from the round (a hint
 * request updates it); only the guess is state here (#846).
 */
export function useGuessArtHints(currentRound: GuessArtRound | null) {
  const [guess, setGuess] = useState<string>('');
  const hintStage = currentRound?.hintLevel || 0;
  const letters = currentRound?.hintLetters ?? NO_LETTERS;

  // New letters at the letter stage drop typed characters they cannot spell.
  const [seenLetters, setSeenLetters] = useState(letters);
  if (letters !== seenLetters) {
    setSeenLetters(letters);
    if (hintStage >= 2 && letters.length > 0) setGuess((prev) => keepPoolLetters(prev, letters));
  }

  const hintLetters = useMemo(() => hintLetterEntries(letters, guess), [letters, guess]);

  return { guess, setGuess, hintStage, hintLetters };
}
