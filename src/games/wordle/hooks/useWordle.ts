/**
 * useWordle.ts - React Hook Managing Wordle Game State & Persistence
 */

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { normalizeWord, wordleEngine } from '../logic/wordleEngine';
import { applyWordleRecord, submitWordleGuess } from '../logic/wordleSubmit';
import { loadFullDictionary } from '../logic/fullDictionary';
import { getTodayDateKey } from '../logic/dailyKey';
import {
  loadDailyGameState,
  saveDailyGameState,
  loadWordleStats,
  saveWordleStats,
  loadDictionaryOnly,
} from '../logic/wordleStorage';
import type { LetterStatus, WordleGameMode, WordleState, WordleStats } from '../logic/types';

export function useWordle(
  language = 'de',
  initialMode: WordleGameMode = 'daily',
  customWord?: string | null,
) {
  const [stats, setStats] = useState<WordleStats>(() => loadWordleStats());
  const [justFinished, setJustFinished] = useState(false);
  const [dictionaryOnly, setDictionaryOnly] = useState<boolean>(() => loadDictionaryOnly());

  // The settings sheet writes the stored value; re-read it when the sheet closes.
  const reloadDictionaryOnly = useCallback(() => setDictionaryOnly(loadDictionaryOnly()), []);

  // Warm the lazy full word list while the dictionary check is on (chunk is precached offline).
  useEffect(() => {
    if (dictionaryOnly) loadFullDictionary(language).catch(() => undefined);
  }, [dictionaryOnly, language]);

  // Cached state for practice mode so switching between modes doesn't lose practice progress
  const practiceStateRef = useRef<{ language: string; state: WordleState } | null>(null);

  const [state, setState] = useState<WordleState>(() => {
    const mode = customWord ? 'duel' : initialMode;
    const dateKey = getTodayDateKey();

    if (mode === 'duel' && customWord) {
      return {
        targetWord: customWord.toUpperCase(),
        guesses: [],
        evaluations: [],
        currentInput: '',
        status: 'playing',
        mode: 'duel',
        dateKey,
        invalidWordShake: false,
        message: null,
      };
    }

    if (mode === 'daily') {
      return loadDailyGameState(language, dateKey);
    }

    return {
      targetWord: wordleEngine.getRandomTargetWord(language),
      guesses: [],
      evaluations: [],
      currentInput: '',
      status: 'playing',
      mode: 'practice',
      dateKey,
      invalidWordShake: false,
      message: null,
    };
  });

  // Save daily game state to storage whenever it changes
  useEffect(() => {
    if (state.mode === 'daily') {
      saveDailyGameState(language, state.dateKey, {
        targetWord: state.targetWord,
        guesses: state.guesses,
        evaluations: state.evaluations,
        status: state.status,
      });
    }
  }, [
    state.targetWord,
    state.guesses,
    state.evaluations,
    state.status,
    state.mode,
    state.dateKey,
    language,
  ]);

  // Save stats to storage whenever stats change
  useEffect(() => {
    saveWordleStats(stats);
  }, [stats]);

  // Handle language change: adjust state if language prop changed
  const [prevLanguage, setPrevLanguage] = useState(language);
  if (prevLanguage !== language) {
    setPrevLanguage(language);
    if (state.mode === 'daily') {
      setState(loadDailyGameState(language, getTodayDateKey()));
    } else if (state.mode === 'practice') {
      const fresh: WordleState = {
        ...state,
        targetWord: wordleEngine.getRandomTargetWord(language),
        guesses: [],
        evaluations: [],
        currentInput: '',
        status: 'playing',
        message: null,
      };
      setState(fresh);
    }
  }

  // Check if date changed (e.g. past midnight) when window regains visibility/focus
  useEffect(() => {
    const handleVisibilityOrFocus = () => {
      if (
        typeof document !== 'undefined' &&
        document.visibilityState === 'visible' &&
        state.mode === 'daily'
      ) {
        const today = getTodayDateKey();
        if (state.dateKey !== today) {
          setState(loadDailyGameState(language, today));
        }
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', handleVisibilityOrFocus);
    }

    return () => {
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', handleVisibilityOrFocus);
      }
    };
  }, [state.mode, state.dateKey, language]);

  // Source of truth for every transition: advanced synchronously by `commit` so several calls in
  // one batch (5x addLetter + submitGuess) each see the previous result; re-synced after commit
  // for the render-phase language reset.
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  });
  const commit = useCallback((next: WordleState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const addLetter = useCallback(
    (letter: string) => {
      const prev = stateRef.current;
      if (prev.status !== 'playing' || prev.currentInput.length >= 5) return;
      const clean = normalizeWord(letter);
      if (!clean || prev.currentInput.length + clean.length > 5) return;
      commit({ ...prev, currentInput: prev.currentInput + clean, message: null });
    },
    [commit],
  );

  const removeLetter = useCallback(() => {
    const prev = stateRef.current;
    if (prev.status !== 'playing' || prev.currentInput.length === 0) return;
    commit({ ...prev, currentInput: prev.currentInput.slice(0, -1), message: null });
  }, [commit]);

  const submitGuess = useCallback(() => {
    const current = stateRef.current;
    const result = submitWordleGuess(current, dictionaryOnly, language);
    if (result.state === current) return;
    commit(result.state);
    const { record } = result;
    if (record) {
      setJustFinished(true);
      setStats((prevStats) => applyWordleRecord(prevStats, record));
    }
  }, [dictionaryOnly, language, commit]);

  const switchMode = useCallback(
    (newMode: WordleGameMode) => {
      setJustFinished(false);
      const prev = stateRef.current;
      if (prev.mode === newMode) {
        // If already in daily mode, check if date rolled over past midnight
        if (newMode === 'daily') {
          const today = getTodayDateKey();
          if (prev.dateKey !== today) commit(loadDailyGameState(language, today));
        }
        return;
      }

      // Cache practice state if switching away from practice
      if (prev.mode === 'practice') {
        practiceStateRef.current = { language, state: prev };
      }

      if (newMode === 'daily') {
        commit(loadDailyGameState(language, getTodayDateKey()));
        return;
      }

      if (newMode === 'practice') {
        // Restore cached in-progress practice state if available
        const cached = practiceStateRef.current;
        if (cached && cached.language === language && cached.state.status === 'playing') {
          commit(cached.state);
          return;
        }
        // Otherwise start a new practice game
        commit({
          targetWord: wordleEngine.getRandomTargetWord(language),
          guesses: [],
          evaluations: [],
          currentInput: '',
          status: 'playing',
          mode: 'practice',
          dateKey: getTodayDateKey(),
          invalidWordShake: false,
          message: null,
        });
      }
    },
    [language, commit],
  );

  const startNewGame = useCallback(
    (mode: WordleGameMode = 'practice', customWord?: string) => {
      setJustFinished(false);
      const today = getTodayDateKey();

      if (mode === 'duel' && customWord) {
        commit({
          targetWord: customWord.toUpperCase(),
          guesses: [],
          evaluations: [],
          currentInput: '',
          status: 'playing',
          mode: 'duel',
          dateKey: today,
          invalidWordShake: false,
          message: null,
        });
      } else if (mode === 'daily') {
        // NEVER overwrite today's daily puzzle if one exists!
        // Load current daily state for today
        commit(loadDailyGameState(language, today));
      } else {
        // Practice mode: generate new target word
        const newState: WordleState = {
          targetWord: wordleEngine.getRandomTargetWord(language),
          guesses: [],
          evaluations: [],
          currentInput: '',
          status: 'playing',
          mode: 'practice',
          dateKey: today,
          invalidWordShake: false,
          message: null,
        };
        practiceStateRef.current = { language, state: newState };
        commit(newState);
      }
    },
    [language, commit],
  );

  const clearShake = useCallback(() => {
    const prev = stateRef.current;
    if (prev.invalidWordShake) commit({ ...prev, invalidWordShake: false });
  }, [commit]);

  const keyStatuses: Record<string, LetterStatus> = useMemo(() => {
    return wordleEngine.getKeyStatuses(state.evaluations);
  }, [state.evaluations]);

  return {
    state,
    stats,
    keyStatuses,
    justFinished,
    dictionaryOnly,
    reloadDictionaryOnly,
    addLetter,
    removeLetter,
    submitGuess,
    switchMode,
    startNewGame,
    clearShake,
  };
}
