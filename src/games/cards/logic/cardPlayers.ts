import type { CardPlayer } from './types';
import { sortByScoreDesc } from '../../../lib/utils/ranking';

/** Fresh roster for a card session; ids are `p1`, `p2`, … in seat order. */
export const createCardPlayers = (names: string[], lives = 0): CardPlayer[] =>
  names.map((name, idx) => ({
    id: `p${idx + 1}`,
    name,
    lives,
    isSwimming: false,
    isEliminated: false,
    score: 0,
    roundScores: [],
    bids: [],
    tricksWon: [],
  }));

/** Players sorted by score, highest first (stable for ties). Does not mutate the input. */
export const rankPlayersByScore = (players: CardPlayer[]): CardPlayer[] =>
  sortByScoreDesc(players, (p) => p.score);

/** `+5` for zero and positive values, `-3` for negative ones. */
export const formatSignedPoints = (value: number): string =>
  value >= 0 ? `+${value}` : `${value}`;

/** Parses a free-text count input; empty or invalid text counts as 0. */
export const parseCountInput = (raw: string | undefined): number => parseInt(raw ?? '', 10) || 0;

/** Sum of all entered counts (e.g. the total of all bids in an Oh Hell round). */
export const sumCountInputs = (inputs: Record<string, string>): number =>
  Object.values(inputs).reduce((acc, raw) => acc + parseCountInput(raw), 0);

/** Converts per-player text inputs to numbers for the round engines. */
export const toCountMap = (
  players: CardPlayer[],
  inputs: Record<string, string>,
): Record<string, number> =>
  Object.fromEntries(players.map((p) => [p.id, parseCountInput(inputs[p.id])]));

/** Rounds entered so far; every round adds one score to every player. */
export const completedRounds = (players: CardPlayer[]): number =>
  players[0]?.roundScores.length ?? 0;

/** Books one round of freely entered points; a player without an entry gets 0. */
export const addRoundScores = (
  players: CardPlayer[],
  deltas: Record<string, number>,
): CardPlayer[] =>
  players.map((p) => {
    const delta = deltas[p.id] || 0;
    return { ...p, score: p.score + delta, roundScores: [...p.roundScores, delta] };
  });

/** Takes the last round of `addRoundScores` back. */
export const removeLastRound = (players: CardPlayer[]): CardPlayer[] =>
  players.map((p) => ({
    ...p,
    score: p.score - (p.roundScores.at(-1) ?? 0),
    roundScores: p.roundScores.slice(0, -1),
  }));
