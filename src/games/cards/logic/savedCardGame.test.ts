import { describe, expect, it } from 'vitest';
import { addRoundScores, completedRounds, createCardPlayers, removeLastRound } from './cardPlayers';
import {
  isOhHellProgress,
  isSavedCardGame,
  isSchwimmenProgress,
  isUniversalProgress,
} from './savedCardGame';

const players = createCardPlayers(['Ada', 'Ben'], 3);
const throughStorage = (v: unknown): unknown => JSON.parse(JSON.stringify(v));

describe('saved card game', () => {
  it('accepts what the trackers save', () => {
    const entry = { round: 1, description: 'Ada', losers: ['p1'], isBlitz: false };
    const schwimmen = { players, selectedLoserIds: ['p1'], roundHistory: [], outcome: null };
    const ohHell = { players, phase: 'tricks', bids: { p1: '2' }, tricks: {} };
    expect(isSavedCardGame(throughStorage({ gameId: 'ohell', players: ['Ada', 'Ben'] }))).toBe(
      true,
    );
    expect(isSchwimmenProgress(throughStorage(schwimmen))).toBe(true);
    for (const outcome of [{ kind: 'draw' }, { kind: 'won', winner: players[0] }]) {
      const over = { ...schwimmen, roundHistory: [{ ...entry, snapshot: players }], outcome };
      expect(isSchwimmenProgress(throughStorage(over))).toBe(true);
    }
    expect(isOhHellProgress(throughStorage(ohHell))).toBe(true);
    expect(isUniversalProgress(throughStorage({ players, deltas: { p1: -5 } }))).toBe(true);
  });

  it('refuses a record that a tracker could not show', () => {
    expect(isSavedCardGame({ gameId: 'ohell', players: [] })).toBe(false);
    expect(isUniversalProgress({ players: [], deltas: {} })).toBe(false);
    expect(isUniversalProgress({ players, deltas: { p1: 'x' } })).toBe(false);
    expect(isUniversalProgress({ players: [{ id: 'p1', name: 'Ada' }], deltas: {} })).toBe(false);
    expect(isOhHellProgress({ players, phase: 'done', bids: {}, tricks: {} })).toBe(false);
    expect(isOhHellProgress(undefined)).toBe(false);
    const broken = { players, selectedLoserIds: [], roundHistory: [{}], outcome: null };
    expect(isSchwimmenProgress(broken)).toBe(false);
    expect(isSchwimmenProgress({ ...broken, roundHistory: [], outcome: { kind: 'won' } })).toBe(
      false,
    );
  });
});

describe('rounds of the universal counter', () => {
  it('counts a round for everyone and takes it back', () => {
    const one = addRoundScores(players, { p1: 7 });
    const two = addRoundScores(one, { p1: -3, p2: 4 });
    expect(two.map((p) => p.score)).toEqual([4, 4]);
    expect(completedRounds(two)).toBe(2);
    expect(removeLastRound(two)).toEqual(one);
    expect(removeLastRound(players)).toEqual(players);
  });
});
