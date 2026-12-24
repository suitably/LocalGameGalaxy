/**
 * The open score sheet of the card trackers as it is kept in storage [ID: GAME-CARDS-SAVED-GAME]
 *
 * One record for all trackers: which game, who plays, and the tracker's own `progress`. Round
 * numbers are not stored; they follow from the rounds entered.
 */
import type { SchwimmenOutcome } from './schwimmenEngine';
import type { CardPlayer } from './types';

export interface SavedCardGame {
  gameId: string;
  /** Names in seat order, for a restart. */
  players: string[];
  /** State of the tracker; each one checks its own shape (guards below). */
  progress?: unknown;
}

export interface SchwimmenHistoryEntry {
  round: number;
  description: string;
  losers: string[];
  isBlitz: boolean;
  blitzWinnerName?: string;
  snapshot: CardPlayer[];
}

export interface SchwimmenProgress {
  players: CardPlayer[];
  selectedLoserIds: string[];
  /** Newest round first. */
  roundHistory: SchwimmenHistoryEntry[];
  outcome: SchwimmenOutcome;
}

export interface OhHellProgress {
  players: CardPlayer[];
  phase: 'bidding' | 'tricks';
  /** Text of the inputs of the open round, by player id. */
  bids: Record<string, string>;
  tricks: Record<string, string>;
}

export interface UniversalProgress {
  players: CardPlayer[];
  /** Points entered for the open round, by player id. */
  deltas: Record<string, number>;
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const isString = (v: unknown): v is string => typeof v === 'string';
const isNumber = (v: unknown): v is number => typeof v === 'number';
const isListOf = <T>(v: unknown, guard: (item: unknown) => item is T): v is T[] =>
  Array.isArray(v) && v.every(guard);
const isMapOf = <T>(v: unknown, guard: (item: unknown) => item is T): v is Record<string, T> =>
  isRecord(v) && Object.values(v).every(guard);

const isCardPlayer = (v: unknown): v is CardPlayer =>
  isRecord(v) &&
  isString(v.id) &&
  isString(v.name) &&
  isNumber(v.lives) &&
  isNumber(v.score) &&
  typeof v.isSwimming === 'boolean' &&
  typeof v.isEliminated === 'boolean' &&
  isListOf(v.roundScores, isNumber) &&
  isListOf(v.bids, isNumber) &&
  isListOf(v.tricksWon, isNumber);

const isRoster = (v: unknown): v is CardPlayer[] => isListOf(v, isCardPlayer) && v.length > 0;

const isHistoryEntry = (v: unknown): v is SchwimmenHistoryEntry =>
  isRecord(v) &&
  isNumber(v.round) &&
  isString(v.description) &&
  isListOf(v.losers, isString) &&
  typeof v.isBlitz === 'boolean' &&
  isRoster(v.snapshot);

const isOutcome = (v: unknown): v is SchwimmenOutcome =>
  v === null ||
  (isRecord(v) && (v.kind === 'draw' || (v.kind === 'won' && isCardPlayer(v.winner))));

export const isSavedCardGame = (v: unknown): v is SavedCardGame =>
  isRecord(v) && isString(v.gameId) && isListOf(v.players, isString) && v.players.length > 0;

/** An open sheet without a result; only the Schwimmen tracker knows its winner (`outcome`). */
export const isRunningCardGame = (v: unknown): boolean =>
  isSavedCardGame(v) && !(isRecord(v.progress) && v.progress.outcome);

export const isSchwimmenProgress = (v: unknown): v is SchwimmenProgress =>
  isRecord(v) &&
  isRoster(v.players) &&
  isListOf(v.selectedLoserIds, isString) &&
  isListOf(v.roundHistory, isHistoryEntry) &&
  isOutcome(v.outcome);

export const isOhHellProgress = (v: unknown): v is OhHellProgress =>
  isRecord(v) &&
  isRoster(v.players) &&
  (v.phase === 'bidding' || v.phase === 'tricks') &&
  isMapOf(v.bids, isString) &&
  isMapOf(v.tricks, isString);

export const isUniversalProgress = (v: unknown): v is UniversalProgress =>
  isRecord(v) && isRoster(v.players) && isMapOf(v.deltas, isNumber);
