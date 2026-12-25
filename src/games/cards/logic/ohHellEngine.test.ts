import { describe, it, expect } from 'vitest';
import { createCardPlayers } from './cardPlayers';
import {
  canCompleteOhHellRound,
  ohHellBidProblem,
  ohHellRounds,
  ohHellTrickProblem,
  processOhHellRound,
  reopenLastOhHellRound,
} from './ohHellEngine';

describe('canCompleteOhHellRound', () => {
  it('allows rounds until the sequence is exhausted', () => {
    expect(canCompleteOhHellRound(0, 3)).toBe(true);
    expect(canCompleteOhHellRound(2, 3)).toBe(true);
  });
  it('rejects completing a round after the last one', () => {
    expect(canCompleteOhHellRound(3, 3)).toBe(false);
  });
});

describe('ohHellRounds', () => {
  it.each([
    [3, 10],
    [6, 8],
    [10, 5],
  ])('%i players go up to %i cards and back down', (players, max) => {
    const rounds = ohHellRounds(players);
    expect(rounds).toHaveLength(2 * max - 1);
    expect(Math.max(...rounds)).toBe(max);
    expect([rounds[0], rounds[max - 1], rounds.at(-1)]).toEqual([1, max, 1]);
  });
});

describe('bids and tricks of a round', () => {
  const ids = ['p1', 'p2'];
  it('needs every bid within the hand and keeps the hook rule', () => {
    expect(ohHellBidProblem(ids, { p1: '1' }, 3, true)).toBe('missingBid');
    expect(ohHellBidProblem(ids, { p1: '4', p2: '0' }, 3, true)).toBe('range');
    expect(ohHellBidProblem(ids, { p1: '-1', p2: '0' }, 3, true)).toBe('range');
    expect(ohHellBidProblem(ids, { p1: '2', p2: '1' }, 3, true)).toBe('hook');
    expect(ohHellBidProblem(ids, { p1: '2', p2: '1' }, 3, false)).toBeNull();
    expect(ohHellBidProblem(ids, { p1: '0', p2: '1' }, 3, true)).toBeNull();
  });
  it('needs the tricks to add up to the cards dealt', () => {
    expect(ohHellTrickProblem(ids, {}, 3)).toBe('trickSum');
    expect(ohHellTrickProblem(ids, { p1: '11' }, 3)).toBe('range');
    expect(ohHellTrickProblem(ids, { p1: '1.5', p2: '1.5' }, 3)).toBe('range');
    expect(ohHellTrickProblem(ids, { p1: '3' }, 3)).toBeNull();
  });
});

describe('reopenLastOhHellRound', () => {
  it('restores the sheet and the entries of the last round', () => {
    const before = createCardPlayers(['Ada', 'Bo']);
    const booked = processOhHellRound(before, { bids: { p1: 1 }, tricks: { p2: 1 } });
    expect(reopenLastOhHellRound(booked.updatedPlayers)).toEqual({
      players: before,
      bids: { p1: '1', p2: '0' },
      tricks: { p1: '0', p2: '1' },
    });
  });
});

describe('processOhHellRound scoring', () => {
  const players = () => createCardPlayers(['Alice', 'Bob']);

  it('awards 20 bonus + 10 per trick on correct prediction', () => {
    const result = processOhHellRound(players(), {
      bids: { p1: 2, p2: 0 },
      tricks: { p1: 2, p2: 0 },
    });
    expect(result.playerDeltas).toEqual({ p1: 40, p2: 20 });
  });

  it('deducts 10 points per trick deviation on incorrect prediction', () => {
    const result = processOhHellRound(players(), {
      bids: { p1: 3, p2: 1 },
      tricks: { p1: 1, p2: 2 },
    });
    expect(result.playerDeltas).toEqual({ p1: -20, p2: -10 });
  });
});
