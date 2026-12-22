import { describe, expect, it } from 'vitest';
import { createCardPlayers } from './cardPlayers';
import { processSchwimmenRound, schwimmenOutcome } from './schwimmenEngine';

describe('Schwimmen draw', () => {
  it('ends the match without a winner when the last players all go under', () => {
    const players = createCardPlayers(['A', 'B'], 3).map((p) => ({
      ...p,
      lives: 0,
      isSwimming: true,
    }));
    const [first, second] = players.map((p) => p.id);
    const both = processSchwimmenRound(players, { losers: [first, second] });
    expect(schwimmenOutcome(both)).toEqual({ kind: 'draw' });
    const one = processSchwimmenRound(players, { losers: [second] });
    expect(schwimmenOutcome(one)).toMatchObject({ kind: 'won', winner: { id: first } });
  });
});
