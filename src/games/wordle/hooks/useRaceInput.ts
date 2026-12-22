/**
 * Typing on the own race board [ID: HOOK-WORDLE-RACE-INPUT]
 *
 * The typed letters belong to one row of one round: they stay until the host's answer adds that
 * row, so nothing is lost when a message is. Words are always checked against the dictionary here,
 * the same for everyone, whatever each device's solo setting says.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { isDictionaryWord } from '../logic/dictionary';
import { loadFullDictionary } from '../logic/fullDictionary';
import type { RaceLang } from '../logic/wordleRace';

interface Options {
  lang: RaceLang;
  round: number;
  guesses: string[];
  onGuess: (guess: string) => void;
}

export function useRaceInput({ lang, round, guesses, onGuess }: Options) {
  const rowKey = `${round}:${guesses.length}`;
  const [typed, setTyped] = useState({ rowKey, text: '' });
  const [problem, setProblem] = useState<{ rowKey: string; message: string } | null>(null);
  const input = typed.rowKey === rowKey ? typed.text : '';
  // Keys can arrive faster than a render.
  const current = useRef(typed);

  useEffect(() => {
    // Offline or a missing chunk: the curated lists still work (`isDictionaryWord`).
    void loadFullDictionary(lang).catch(() => {});
  }, [lang]);

  const edit = useCallback(
    (change: (text: string) => string) => {
      const before = current.current.rowKey === rowKey ? current.current.text : '';
      current.current = { rowKey, text: change(before) };
      setTyped(current.current);
      setProblem(null);
    },
    [rowKey],
  );
  const addLetter = useCallback(
    (char: string) => edit((text) => (text.length < 5 ? text + char.toUpperCase() : text)),
    [edit],
  );
  const removeLetter = useCallback(() => edit((text) => text.slice(0, -1)), [edit]);

  const submit = useCallback(async () => {
    const word = current.current.rowKey === rowKey ? current.current.text : '';
    const reject = (message: string) => setProblem({ rowKey, message });
    if (word.length !== 5) return reject('wordle.not_enough_letters');
    if (guesses.includes(word)) return reject('wordle.room.already_guessed');
    await loadFullDictionary(lang).catch(() => {});
    if (!isDictionaryWord(word, lang)) return reject('wordle.not_in_dictionary');
    onGuess(word);
  }, [rowKey, lang, guesses, onGuess]);

  const message = problem?.rowKey === rowKey ? problem.message : null;
  return { input, message, addLetter, removeLetter, submit };
}
