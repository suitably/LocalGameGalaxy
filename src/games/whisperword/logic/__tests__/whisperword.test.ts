import { describe, expect, it } from 'vitest';
import {
  ANSWER_BUDGET,
  INITIAL_STATE,
  accuseCandidates,
  assignRoles,
  drawWordOptions,
  maxForgers,
  revealOrder,
  whisperwordReducer,
} from '../whisperword';
import type { WhisperwordAction, WhisperwordState } from '../types';
import { WORDS } from '../words';

/** Deterministic pseudo random numbers. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

const NAMES = ['Ada', 'Ben', 'Cleo', 'Dan', 'Eve'];
const SETTINGS = { difficulty: 'easy', forgerCount: 1, timerSeconds: 240 } as const;

function play(actions: WhisperwordAction[], from: WhisperwordState = INITIAL_STATE) {
  return actions.reduce(whisperwordReducer, from);
}

function startedRound(names = NAMES, forgerCount = 1) {
  const players = assignRoles(names, forgerCount, seeded(7));
  const state = play([
    { type: 'start', players, settings: SETTINGS, options: ['lamp', 'river', 'violin'] },
    { type: 'pickWord', word: 'river' },
    ...revealOrder(players).map(() => ({ type: 'nextReveal' }) as const),
  ]);
  return { players, state };
}

describe('assignRoles', () => {
  it('deals one archivist, one confidant and the asked number of forgers', () => {
    for (let seed = 1; seed < 30; seed++) {
      const players = assignRoles(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'], 2, seeded(seed));
      const count = (role: string) => players.filter((p) => p.role === role).length;
      expect(count('archivist')).toBe(1);
      expect(count('confidant')).toBe(1);
      expect(count('forger')).toBe(2);
      expect(count('reader')).toBe(4);
      expect(players.map((p) => p.name)).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']);
    }
  });

  it('limits the forgers to what the table size allows', () => {
    expect(maxForgers(4)).toBe(1);
    expect(maxForgers(7)).toBe(2);
    const players = assignRoles(NAMES, 2, seeded(3));
    expect(players.filter((p) => p.role === 'forger')).toHaveLength(1);
    expect(assignRoles(NAMES, 0, seeded(3)).filter((p) => p.role === 'forger')).toHaveLength(1);
  });
});

describe('drawWordOptions', () => {
  it('draws three different words from the list', () => {
    const options = drawWordOptions(WORDS.en.easy, seeded(11));
    expect(new Set(options).size).toBe(3);
    for (const o of options) expect(WORDS.en.easy).toContain(o);
  });
});

describe('word lists', () => {
  it('have enough unique words in every language and difficulty', () => {
    for (const lang of ['de', 'en'] as const) {
      for (const difficulty of ['easy', 'medium', 'hard'] as const) {
        const list = WORDS[lang][difficulty];
        expect(list.length).toBeGreaterThanOrEqual(30);
        expect(new Set(list).size).toBe(list.length);
      }
    }
  });
});

describe('whisperwordReducer', () => {
  it('does not start with too few players or no words', () => {
    const players = assignRoles(['A', 'B', 'C'], 1, seeded(1));
    expect(play([{ type: 'start', players, settings: SETTINGS, options: ['x'] }])).toBe(
      INITIAL_STATE,
    );
    const five = assignRoles(NAMES, 1, seeded(1));
    expect(play([{ type: 'start', players: five, settings: SETTINGS, options: [] }])).toBe(
      INITIAL_STATE,
    );
  });

  it('only accepts a word from the options', () => {
    const players = assignRoles(NAMES, 1, seeded(1));
    const pick = play([{ type: 'start', players, settings: SETTINGS, options: ['a', 'b'] }]);
    expect(whisperwordReducer(pick, { type: 'pickWord', word: 'z' })).toBe(pick);
    expect(whisperwordReducer(pick, { type: 'pickWord', word: 'b' })).toMatchObject({
      phase: 'reveal',
      word: 'b',
      index: 0,
    });
  });

  it('shows the word to everyone but the archivist, then opens the questions', () => {
    const { state } = startedRound();
    expect(state).toMatchObject({ phase: 'questions', word: 'river' });
  });

  it('counts answers and ends the round when the budget is used up', () => {
    const { state } = startedRound();
    const one = whisperwordReducer(state, { type: 'answer', answer: 'yes' });
    expect(one).toMatchObject({ phase: 'questions', answers: { yes: 1, no: 0, maybe: 0 } });
    const spent = play(
      Array.from({ length: ANSWER_BUDGET }, () => ({ type: 'answer', answer: 'no' }) as const),
      state,
    );
    expect(spent).toMatchObject({ phase: 'accuse', end: 'answers' });
  });

  it('lets the forgers win a solved round only by naming the confidant', () => {
    const { players, state } = startedRound();
    const accuse = whisperwordReducer(state, { type: 'solved' });
    expect(accuse).toMatchObject({ phase: 'accuse', end: 'solved' });
    const confidant = players.find((p) => p.role === 'confidant')!;
    const reader = players.find((p) => p.role === 'reader')!;
    const forger = players.find((p) => p.role === 'forger')!;
    expect(whisperwordReducer(accuse, { type: 'accuse', playerId: confidant.id })).toMatchObject({
      phase: 'result',
      winner: 'forgers',
      accusedId: confidant.id,
    });
    expect(whisperwordReducer(accuse, { type: 'accuse', playerId: reader.id })).toMatchObject({
      winner: 'readers',
    });
    // A forger cannot be named as the confidant.
    expect(whisperwordReducer(accuse, { type: 'accuse', playerId: forger.id })).toBe(accuse);
    expect(accuseCandidates(players, true).map((p) => p.role)).not.toContain('forger');
  });

  it('lets the readers win an unsolved round only by naming a forger', () => {
    const { players, state } = startedRound();
    const accuse = whisperwordReducer(state, { type: 'timeUp' });
    expect(accuse).toMatchObject({ phase: 'accuse', end: 'time' });
    const forger = players.find((p) => p.role === 'forger')!;
    const confidant = players.find((p) => p.role === 'confidant')!;
    const archivist = players.find((p) => p.role === 'archivist')!;
    expect(whisperwordReducer(accuse, { type: 'accuse', playerId: forger.id })).toMatchObject({
      winner: 'readers',
    });
    expect(whisperwordReducer(accuse, { type: 'accuse', playerId: confidant.id })).toMatchObject({
      winner: 'forgers',
    });
    expect(whisperwordReducer(accuse, { type: 'accuse', playerId: archivist.id })).toBe(accuse);
  });

  it('ignores actions that do not fit the phase and resets to the lobby', () => {
    const { state } = startedRound();
    expect(whisperwordReducer(state, { type: 'nextReveal' })).toBe(state);
    expect(whisperwordReducer(state, { type: 'accuse', playerId: 'p0' })).toBe(state);
    expect(whisperwordReducer(INITIAL_STATE, { type: 'solved' })).toBe(INITIAL_STATE);
    expect(whisperwordReducer(state, { type: 'reset' })).toBe(INITIAL_STATE);
  });
});
