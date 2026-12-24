/**
 * Round state and stored settings of Whisperword (Flüsterwort) [ID: GAME-WHISPERWORD-STATE]
 */
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import type { CountdownClock } from '../../../hooks/usePausableCountdown';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import type { Answer, Difficulty, WhisperwordSettings, WhisperwordState } from '../logic/types';
import {
  INITIAL_STATE,
  assignRoles,
  drawWordOptions,
  maxForgers,
  whisperwordReducer,
} from '../logic/whisperword';
import { isRunningRound, isSavedWhisperwordRound } from '../logic/savedRound';
import { wordsFor } from '../logic/words';

const DEFAULT_SETTINGS: WhisperwordSettings = {
  difficulty: 'easy',
  forgerCount: 1,
  timerSeconds: 240,
};
const DIFFICULTIES: readonly Difficulty[] = ['easy', 'medium', 'hard'];
export const TIMER_CHOICES: readonly number[] = [180, 240, 300, 420];

function loadSettings(): WhisperwordSettings {
  const raw = storage.getJson<Partial<WhisperwordSettings> | null>(
    STORAGE_KEYS.WHISPERWORD_SETTINGS,
    null,
  );
  return {
    difficulty: DIFFICULTIES.find((d) => d === raw?.difficulty) ?? DEFAULT_SETTINGS.difficulty,
    forgerCount: raw?.forgerCount === 2 ? 2 : 1,
    timerSeconds:
      TIMER_CHOICES.find((s) => s === raw?.timerSeconds) ?? DEFAULT_SETTINGS.timerSeconds,
  };
}

const loadRound = (fallback: WhisperwordState): WhisperwordState =>
  storage.getValidated(STORAGE_KEYS.WHISPERWORD_ROUND, isSavedWhisperwordRound, fallback);

/**
 * The round is saved after every change; one found in storage waits behind `isWaiting` until
 * somebody continues it, so nobody sees an open card after a reload (#1374).
 */
export function useWhisperwordState(lobbyPlayers: Array<{ name: string }>, language: string) {
  const [state, dispatch] = useReducer(whisperwordReducer, INITIAL_STATE, loadRound);
  const [isWaiting, setIsWaiting] = useState(() => isRunningRound(state));
  const [settings, setSettings] = useState(loadSettings);

  useEffect(() => {
    if (isRunningRound(state)) storage.setJson(STORAGE_KEYS.WHISPERWORD_ROUND, state);
    else storage.remove(STORAGE_KEYS.WHISPERWORD_ROUND);
  }, [state]);

  const settingsRef = useRef(settings);

  const changeSettings = useCallback((patch: Partial<WhisperwordSettings>) => {
    const next = { ...settingsRef.current, ...patch };
    settingsRef.current = next;
    storage.setJson(STORAGE_KEYS.WHISPERWORD_SETTINGS, next);
    setSettings(next);
  }, []);

  const playerCount = lobbyPlayers.length;
  /** The stored count, held to what this table size allows. */
  const forgerCount = Math.min(settings.forgerCount, maxForgers(playerCount));

  const start = () => {
    const names = lobbyPlayers.map((p) => p.name);
    dispatch({
      type: 'start',
      players: assignRoles(names, forgerCount),
      settings: { ...settings, forgerCount },
      options: drawWordOptions(wordsFor(language, settings.difficulty)),
    });
  };

  return {
    state,
    isWaiting,
    continueRound: () => setIsWaiting(false),
    settings: { ...settings, forgerCount },
    changeSettings,
    start,
    pickWord: (word: string) => dispatch({ type: 'pickWord', word }),
    nextReveal: () => dispatch({ type: 'nextReveal' }),
    answer: (answer: Answer) => dispatch({ type: 'answer', answer }),
    saveClock: (clock: CountdownClock) => dispatch({ type: 'clock', clock }),
    solved: () => dispatch({ type: 'solved' }),
    timeUp: useCallback(() => dispatch({ type: 'timeUp' }), []),
    accuse: (playerId: string) => dispatch({ type: 'accuse', playerId }),
    reset: () => {
      dispatch({ type: 'reset' });
      setIsWaiting(false);
    },
  };
}
