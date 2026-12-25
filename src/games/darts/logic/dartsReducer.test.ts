import { describe, it, expect } from 'vitest';
import {
  countUpRound,
  createInitialState,
  dartsReducer,
  getDartsResult,
  type DartsState,
} from './dartsReducer';
import { parseDartsState } from './dartsStorage';
import type { DartThrow, GameMode, Turn } from './dartsTypes';

const t = (value: DartThrow['value'], multiplier: DartThrow['multiplier'] = 1): DartThrow => ({
  value,
  multiplier,
  score: value * multiplier,
});

function start(mode: GameMode, doubleOut = true): DartsState {
  const s = createInitialState(null, ['Player 1', 'Player 2']);
  return { ...s, settings: { mode, doubleOut } };
}

function throwAll(state: DartsState, throws: DartThrow[]): DartsState {
  return throws.reduce((s, throwData) => dartsReducer(s, { type: 'addThrow', throwData }), state);
}

function remaining(score: number, doubleOut = true): DartsState {
  return {
    ...start('301', doubleOut),
    turns: [
      {
        playerId: '1',
        throws: [{ value: 0, multiplier: 1, score: 301 - score }],
        scoreBefore: 301,
        scoreAfter: score,
        busted: false,
      },
    ],
  };
}

describe('dartsReducer', () => {
  it('ends a turn after three throws and rotates the player', () => {
    const s = throwAll(start('501'), [t(20), t(20), t(20)]);
    expect(s.turns).toHaveLength(1);
    expect(s.turns[0]).toMatchObject({ playerId: '1', scoreBefore: 501, scoreAfter: 441 });
    expect(s.currentPlayerIndex).toBe(1);
    expect(s.currentTurnThrows).toEqual([]);
  });

  it('busts below zero and keeps the score before the turn', () => {
    const after = dartsReducer(remaining(10), { type: 'addThrow', throwData: t(20) });
    expect(after.turns.at(-1)).toMatchObject({ busted: true, scoreBefore: 10, scoreAfter: 10 });
    expect(after.currentPlayerIndex).toBe(1);
    expect(after.winner).toBeNull();
  });

  it('busts on remaining 1 with double-out', () => {
    const after = dartsReducer(remaining(21), { type: 'addThrow', throwData: t(20) });
    expect(after.turns.at(-1)).toMatchObject({ busted: true, scoreAfter: 21 });
  });

  it('declares the winner on a double-out finish and on the bullseye', () => {
    const mk = (remaining: number): DartsState => ({
      ...start('301'),
      turns: [
        {
          playerId: '1',
          throws: [{ value: 0, multiplier: 1, score: 301 - remaining }],
          scoreBefore: 301,
          scoreAfter: remaining,
          busted: false,
        },
      ],
    });
    const dbl = dartsReducer(mk(40), { type: 'addThrow', throwData: t(20, 2) });
    expect(dbl.winner).toBe('1');
    expect(dbl.currentPlayerIndex).toBe(0);
    const bull = dartsReducer(mk(50), { type: 'addThrow', throwData: t(25, 2) });
    expect(bull.winner).toBe('1');
    const single = dartsReducer(mk(20), { type: 'addThrow', throwData: t(20) });
    expect(single.winner).toBeNull();
    expect(single.turns.at(-1)?.busted).toBe(true);
    const locked = dartsReducer(dbl, { type: 'addThrow', throwData: t(1) });
    expect(locked).toBe(dbl);
  });

  it('finishes on a single when double-out is off', () => {
    const s: DartsState = {
      ...start('301', false),
      turns: [
        {
          playerId: '1',
          throws: [{ value: 0, multiplier: 1, score: 281 }],
          scoreBefore: 301,
          scoreAfter: 20,
          busted: false,
        },
      ],
    };
    expect(dartsReducer(s, { type: 'addThrow', throwData: t(20) }).winner).toBe('1');
  });

  it('count-up adds scores and never busts or wins', () => {
    const s = throwAll(start('count_up'), [t(20, 3), t(20, 3), t(20, 3), t(1)]);
    expect(s.turns[0]).toMatchObject({ scoreBefore: 0, scoreAfter: 180, busted: false });
    expect(s.winner).toBeNull();
    expect(s.currentPlayerIndex).toBe(1);
    expect(s.currentTurnThrows).toEqual([t(1)]);
  });

  it('undo removes a throw within a turn', () => {
    const s = dartsReducer(throwAll(start('501'), [t(20), t(5)]), { type: 'undo' });
    expect(s.currentTurnThrows).toEqual([t(20)]);
  });

  it('undo across a turn boundary restores the previous player and throws', () => {
    const done = throwAll(start('501'), [t(20), t(20), t(20)]);
    const s = dartsReducer(done, { type: 'undo' });
    expect(s.turns).toHaveLength(0);
    expect(s.currentPlayerIndex).toBe(0);
    expect(s.currentTurnThrows).toEqual([t(20), t(20)]);
  });

  it('undo after a win clears the winner', () => {
    const s: DartsState = {
      ...start('301'),
      turns: [
        {
          playerId: '1',
          throws: [{ value: 0, multiplier: 1, score: 261 }],
          scoreBefore: 301,
          scoreAfter: 40,
          busted: false,
        },
      ],
    };
    const won = dartsReducer(s, { type: 'addThrow', throwData: t(20, 2) });
    const undone = dartsReducer(won, { type: 'undo' });
    expect(undone.winner).toBeNull();
    expect(undone.currentPlayerIndex).toBe(0);
    expect(undone.turns).toHaveLength(1);
    expect(undone.currentTurnThrows).toEqual([]);
  });

  it('undo on an empty game is a no-op', () => {
    const s = start('501');
    expect(dartsReducer(s, { type: 'undo' })).toEqual(s);
  });

  it('updateSettings resets progress only when the mode changes', () => {
    const played = throwAll(start('501'), [t(20)]);
    const same = dartsReducer(played, { type: 'updateSettings', settings: { doubleOut: false } });
    expect(same.currentTurnThrows).toHaveLength(1);
    expect(same.settings).toEqual({ mode: '501', doubleOut: false });
    const changed = dartsReducer(played, { type: 'updateSettings', settings: { mode: '301' } });
    expect(changed.currentTurnThrows).toEqual([]);
    expect(changed.settings.mode).toBe('301');
  });

  it('updatePlayers resets progress only when the roster ids change', () => {
    const played = throwAll(start('501'), [t(20)]);
    const renamed = dartsReducer(played, {
      type: 'updatePlayers',
      players: [
        { id: '1', name: 'A' },
        { id: '2', name: 'B' },
      ],
    });
    expect(renamed.currentTurnThrows).toHaveLength(1);
    expect(renamed.players[0].name).toBe('A');
    const added = dartsReducer(played, {
      type: 'updatePlayers',
      players: [...played.players, { id: '3', name: 'C' }],
    });
    expect(added.currentTurnThrows).toEqual([]);
    expect(added.players).toHaveLength(3);
  });

  it('reset clears progress but keeps settings and players', () => {
    const played = throwAll(start('501'), [t(20), t(20), t(20), t(5)]);
    const s = dartsReducer(played, { type: 'reset' });
    expect(s).toEqual(start('501'));
  });
});

describe('parseDartsState (corrupt state)', () => {
  it('rejects non-objects, missing settings and empty rosters', () => {
    expect(parseDartsState(null)).toBeNull();
    expect(parseDartsState('x')).toBeNull();
    expect(parseDartsState({ players: [{ id: '1', name: 'A' }] })).toBeNull();
    expect(parseDartsState({ settings: {}, players: [] })).toBeNull();
    expect(parseDartsState({ settings: {}, players: 'no' })).toBeNull();
  });

  it('fills defaults and clamps an invalid current player index', () => {
    const s = parseDartsState({
      settings: {},
      players: [{ id: '1', name: 'A' }],
      turns: 'bad',
      currentPlayerIndex: 5,
      currentTurnThrows: null,
    });
    expect(s).toEqual({
      settings: { mode: '501', doubleOut: true },
      players: [{ id: '1', name: 'A' }],
      turns: [],
      currentPlayerIndex: 0,
      currentTurnThrows: [],
      winner: null,
    });
  });
});

describe('count-up', () => {
  const turn = (score: DartThrow['value']) => [t(score), t(0), t(0)];
  /** `rounds` full rounds: player 1 scores `a` per turn, player 2 `b`. */
  const play = (rounds: number, a: DartThrow['value'], b: DartThrow['value']) =>
    throwAll(
      start('count_up'),
      Array.from({ length: rounds }, () => [...turn(a), ...turn(b)]).flat(),
    );

  it('runs while fewer than 8 full rounds are played', () => {
    const s = play(7, 20, 19);
    expect(getDartsResult(s)).toEqual({ status: 'running' });
    expect(countUpRound(s)).toBe(8);
    expect(countUpRound(start('count_up'))).toBe(1);
  });

  it('ends after 8 rounds with the highest total and blocks further throws', () => {
    const s = play(8, 19, 20);
    expect(getDartsResult(s)).toEqual({ status: 'won', winnerId: '2' });
    expect(countUpRound(s)).toBe(8);
    expect(dartsReducer(s, { type: 'addThrow', throwData: t(20) })).toBe(s);
  });

  it('is a draw on equal totals', () => {
    expect(getDartsResult(play(8, 20, 20))).toEqual({ status: 'draw', playerIds: ['1', '2'] });
  });

  it('lets a longer game saved before the limit finish its round first', () => {
    const saved = play(8, 20, 19);
    const extra: Turn = {
      playerId: '1',
      throws: [t(1), t(0), t(0)],
      scoreBefore: 160,
      scoreAfter: 161,
      busted: false,
    };
    const midRound = { ...saved, turns: [...saved.turns, extra], currentPlayerIndex: 1 };
    expect(getDartsResult(midRound)).toEqual({ status: 'running' });
    // Player 2 catches up in the turn that was still owed: 152 + 20 against 161.
    const done = throwAll(midRound, turn(20));
    expect(getDartsResult(done)).toEqual({ status: 'won', winnerId: '2' });
    // Saved in the middle of a turn: that turn goes on, too.
    const midTurn = { ...saved, currentTurnThrows: [t(5)] };
    expect(getDartsResult(midTurn)).toEqual({ status: 'running' });
  });

  it('undo reopens a finished game', () => {
    const s = dartsReducer(play(8, 20, 19), { type: 'undo' });
    expect(getDartsResult(s)).toEqual({ status: 'running' });
    expect(s.currentPlayerIndex).toBe(1);
    expect(s.currentTurnThrows).toHaveLength(2);
  });

  it('a saved finished game loads as finished', () => {
    const loaded = parseDartsState(JSON.parse(JSON.stringify(play(8, 20, 19))));
    expect(getDartsResult(loaded!)).toEqual({ status: 'won', winnerId: '1' });
  });
});
