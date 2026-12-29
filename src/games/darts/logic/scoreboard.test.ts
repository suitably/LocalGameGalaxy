import { describe, expect, it } from 'vitest';
import { makeThrow } from './dartThrow';
import type { Turn } from './dartsTypes';
import { lastTurnOf, splitPlayers } from './scoreboard';

const [anna, ben, carla] = ['Anna', 'Ben', 'Carla'].map((name) => ({ id: name[0], name }));
const players = [anna, ben, carla];

describe('splitPlayers', () => {
  it('puts the player in turn on the card and keeps the order of the others', () => {
    expect(splitPlayers(players, 1, { status: 'running' })).toEqual({
      focus: [ben],
      others: [anna, carla],
    });
  });

  it('puts the winner on the card, whoever threw last', () => {
    expect(splitPlayers(players, 0, { status: 'won', winnerId: 'C' })).toEqual({
      focus: [carla],
      others: [anna, ben],
    });
  });

  it('puts everyone tied for a draw on the card', () => {
    expect(splitPlayers(players, 1, { status: 'draw', playerIds: ['A', 'C'] })).toEqual({
      focus: [anna, carla],
      others: [ben],
    });
  });

  it('falls back to the player in turn when the saved winner is gone', () => {
    expect(splitPlayers(players, 2, { status: 'won', winnerId: 'X' }).focus).toEqual([carla]);
  });
});

describe('lastTurnOf', () => {
  const turn = (
    playerId: string,
    scoreBefore: number,
    scoreAfter: number,
    busted = false,
  ): Turn => ({
    playerId,
    throws: [makeThrow(20, 1)],
    scoreBefore,
    scoreAfter,
    busted,
  });

  it('is null before the first turn', () => {
    expect(lastTurnOf([turn('A', 301, 281)], 'B')).toBeNull();
  });

  it('gives the points of the newest turn, counting down or up', () => {
    const turns = [turn('A', 301, 281), turn('B', 0, 45), turn('A', 281, 221)];
    expect(lastTurnOf(turns, 'A')).toEqual({ busted: false, points: 60 });
    expect(lastTurnOf(turns, 'B')).toEqual({ busted: false, points: 45 });
  });

  it('says that a turn was busted', () => {
    expect(lastTurnOf([turn('A', 10, 10, true)], 'A')).toEqual({ busted: true, points: 0 });
  });
});
