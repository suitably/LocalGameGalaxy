/**
 * Types of Whisperword (Flüsterwort) [ID: GAME-WHISPERWORD-TYPES]
 */

import type { CountdownClock } from '../../../hooks/usePausableCountdown';

/** The archivist is public; forgers and the confidant know the word in secret; readers know nothing. */
export type Role = 'archivist' | 'forger' | 'confidant' | 'reader';
export type Difficulty = 'easy' | 'medium' | 'hard';
export type Answer = 'yes' | 'no' | 'maybe';
export type Team = 'readers' | 'forgers';
/** Why the question round ended. */
export type RoundEnd = 'solved' | 'time' | 'answers';

export interface WhisperwordPlayer {
  id: string;
  name: string;
  role: Role;
}

export interface WhisperwordSettings {
  difficulty: Difficulty;
  forgerCount: number;
  /** Length of the question round in seconds. */
  timerSeconds: number;
}

export type AnswerCounts = Record<Answer, number>;

interface Round {
  players: WhisperwordPlayer[];
  settings: WhisperwordSettings;
}

export type WhisperwordState =
  | { phase: 'lobby' }
  /** The archivist picks the secret word from a few options. */
  | (Round & { phase: 'pick'; options: string[] })
  /** The device goes round; `index` counts through everyone but the archivist. */
  | (Round & { phase: 'reveal'; word: string; index: number })
  | (Round & { phase: 'questions'; word: string; answers: AnswerCounts; clock: CountdownClock })
  /** Solved: the forgers name the confidant. Not solved: the table names a forger. */
  | (Round & { phase: 'accuse'; word: string; end: RoundEnd })
  | (Round & { phase: 'result'; word: string; end: RoundEnd; accusedId: string; winner: Team });

export type WhisperwordAction =
  | {
      type: 'start';
      players: WhisperwordPlayer[];
      settings: WhisperwordSettings;
      options: string[];
    }
  | { type: 'pickWord'; word: string }
  | { type: 'nextReveal' }
  | { type: 'answer'; answer: Answer }
  /** The question timer moved on, was paused or resumed. */
  | { type: 'clock'; clock: CountdownClock }
  | { type: 'solved' }
  | { type: 'timeUp' }
  | { type: 'accuse'; playerId: string }
  | { type: 'reset' };
