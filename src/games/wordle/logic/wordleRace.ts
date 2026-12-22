/**
 * wordleRace.ts - pure rules of the party-room race [ID: GAME-WORDLE-RACE]
 *
 * Everyone guesses the same word on their own phone. Fewest guesses wins, a tie goes to the
 * faster player (host clock). The host keeps the only copy of the state; `wordleRaceView` hides
 * the word and the other players' letters until the round is over.
 */
import { isDictionaryWord } from './dictionary';
import { getLoadedFullDictionary } from './fullDictionary';
import { wordleEngine } from './wordleEngine';
import type { EvaluatedLetter, LetterStatus } from './types';

export const RACE_MAX_GUESSES = 6;

export type RaceLang = 'de' | 'en';
type RacePhase = 'lobby' | 'playing' | 'results';

interface RaceSeat {
  id: string;
  name: string;
}

interface RacePlayer extends RaceSeat {
  guesses: string[];
  /** Milliseconds from round start to the right guess. */
  solvedMs: number | null;
  /** Rounds won since the room game was opened. */
  wins: number;
}

export interface RaceState {
  hostId: string;
  phase: RacePhase;
  lang: RaceLang;
  target: string;
  round: number;
  startedAt: number;
  players: RacePlayer[];
}

export type RaceAction =
  | { type: 'SETUP'; hostId: string; players: RaceSeat[] }
  | { type: 'START'; hostId: string; players: RaceSeat[]; lang: RaceLang; target: string }
  | { type: 'GUESS'; playerId: string; guess: string }
  /** The host ends a round somebody does not finish. */
  | { type: 'FINISH' };

export const INITIAL_RACE_STATE: RaceState = {
  hostId: '',
  phase: 'lobby',
  lang: 'de',
  target: '',
  round: 0,
  startedAt: 0,
  players: [],
};

const seatPlayers = (seats: RaceSeat[], before: RacePlayer[]): RacePlayer[] =>
  seats.map(({ id, name }) => ({
    id,
    name,
    guesses: [],
    solvedMs: null,
    wins: before.find((p) => p.id === id)?.wins ?? 0,
  }));

const isDone = (p: RacePlayer) => p.solvedMs !== null || p.guesses.length >= RACE_MAX_GUESSES;

/** Solvers first: fewest guesses, then time. Those who did not solve keep their seat order. */
export function rankRace<P extends { solvedMs: number | null; guesses: number | string[] }>(
  players: P[],
): P[] {
  const count = (p: P) => (Array.isArray(p.guesses) ? p.guesses.length : p.guesses);
  return [...players].sort((a, b) => {
    if (a.solvedMs === null || b.solvedMs === null) {
      return Number(a.solvedMs === null) - Number(b.solvedMs === null);
    }
    return count(a) - count(b) || a.solvedMs - b.solvedMs;
  });
}

function finishRound(state: RaceState): RaceState {
  const best = rankRace(state.players)[0];
  const winnerId = best && best.solvedMs !== null ? best.id : null;
  return {
    ...state,
    phase: 'results',
    players: state.players.map((p) => (p.id === winnerId ? { ...p, wins: p.wins + 1 } : p)),
  };
}

/**
 * The host checks the word too, not only the sender. Until it has the full list (`useWordleRoom`
 * loads it) it takes the sender's check: the small lists alone would refuse valid words.
 */
const isRaceWord = (guess: string, lang: RaceLang) =>
  /^[A-Z]{5}$/.test(guess) && (!getLoadedFullDictionary(lang) || isDictionaryWord(guess, lang));

export function wordleRaceReducer(state: RaceState, action: RaceAction, now: number): RaceState {
  switch (action.type) {
    case 'SETUP': {
      if (state.phase !== 'lobby') return state;
      const same =
        state.hostId === action.hostId &&
        state.players.length === action.players.length &&
        action.players.every(
          (p, i) => state.players[i].id === p.id && state.players[i].name === p.name,
        );
      if (same) return state;
      // A lobby restored after a reload keeps the win counts.
      return {
        ...state,
        hostId: action.hostId,
        players: seatPlayers(action.players, state.players),
      };
    }
    case 'START':
      if (state.phase === 'playing' || action.players.length === 0) return state;
      return {
        hostId: action.hostId,
        phase: 'playing',
        lang: action.lang,
        target: action.target,
        round: state.round + 1,
        startedAt: now,
        players: seatPlayers(action.players, state.players),
      };
    case 'GUESS': {
      if (state.phase !== 'playing' || !isRaceWord(action.guess, state.lang)) return state;
      const player = state.players.find((p) => p.id === action.playerId);
      // A repeated word is a double tap or a resent message: it costs no attempt.
      if (!player || isDone(player) || player.guesses.includes(action.guess)) return state;
      const next: RacePlayer = {
        ...player,
        guesses: [...player.guesses, action.guess],
        solvedMs: action.guess === state.target ? Math.max(0, now - state.startedAt) : null,
      };
      const players = state.players.map((p) => (p === player ? next : p));
      const updated = { ...state, players };
      return players.every(isDone) ? finishRound(updated) : updated;
    }
    case 'FINISH':
      return state.phase === 'playing' ? finishRound(state) : state;
    default:
      return state;
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

const isRacePlayer = (value: unknown): boolean =>
  isRecord(value) &&
  typeof value.id === 'string' &&
  typeof value.name === 'string' &&
  typeof value.wins === 'number' &&
  (value.solvedMs === null || typeof value.solvedMs === 'number') &&
  Array.isArray(value.guesses) &&
  value.guesses.every((g) => typeof g === 'string');

/** Whether a stored value is still a race this version can go on with. */
export function isRaceState(value: unknown): value is RaceState {
  return (
    isRecord(value) &&
    typeof value.hostId === 'string' &&
    ['lobby', 'playing', 'results'].includes(value.phase as string) &&
    (value.lang === 'de' || value.lang === 'en') &&
    typeof value.target === 'string' &&
    typeof value.round === 'number' &&
    typeof value.startedAt === 'number' &&
    Array.isArray(value.players) &&
    value.players.every(isRacePlayer)
  );
}

/** What a reload of the host page needs: after a round only the win counts, not word or guesses. */
export function raceForKeeping(state: RaceState): RaceState {
  if (state.phase !== 'results') return state;
  return {
    ...state,
    phase: 'lobby',
    target: '',
    players: seatPlayers(state.players, state.players),
  };
}

export function wordleRaceAllows(
  _state: RaceState,
  action: RaceAction,
  from: string,
  hostId: string,
): boolean {
  return action.type === 'GUESS' ? action.playerId === from : from === hostId;
}

/** What everybody may see of a player: colours during the round, the words after it. */
export interface RacePlayerView extends RaceSeat {
  wins: number;
  guesses: number;
  solvedMs: number | null;
  done: boolean;
  pattern: LetterStatus[][];
  words: string[] | null;
}

export interface RaceView {
  hostId: string;
  phase: RacePhase;
  lang: RaceLang;
  round: number;
  players: RacePlayerView[];
  /** This device's own board; `null` without a seat. */
  me: { guesses: string[]; evaluations: EvaluatedLetter[][] } | null;
  /** The word, once the round is over. */
  target: string | null;
}

export function wordleRaceView(state: RaceState, seat: number | null): RaceView {
  const over = state.phase === 'results';
  const evaluate = (p: RacePlayer) =>
    p.guesses.map((g) => wordleEngine.evaluateGuess(g, state.target));
  const mine = seat === null ? undefined : state.players[seat];
  return {
    hostId: state.hostId,
    phase: state.phase,
    lang: state.lang,
    round: state.round,
    players: state.players.map((p) => ({
      id: p.id,
      name: p.name,
      wins: p.wins,
      guesses: p.guesses.length,
      solvedMs: p.solvedMs,
      done: isDone(p),
      pattern: evaluate(p).map((row) => row.map((l) => l.status)),
      words: over ? p.guesses : null,
    })),
    me: mine ? { guesses: mine.guesses, evaluations: evaluate(mine) } : null,
    target: over ? state.target : null,
  };
}
