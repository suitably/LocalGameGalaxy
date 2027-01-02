import i18n from 'i18next';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { kniffelReducer, INITIAL_KNIFFEL_STATE } from '../../games/kniffel/logic/kniffelReducer';
import { INITIAL_KNISTER_STATE } from '../../games/knister/logic/knisterReducer';
import { knisterLocalReducer } from '../../games/knister/logic/knisterLocal';
import { createInitialState, dartsReducer } from '../../games/darts/logic/dartsReducer';
import { createInitialSheet } from '../../games/qwixx/logic/qwixxSheet';
import { sudokuGenerator } from '../../games/sudoku/logic/sudokuGenerator';
import { emptySession, sessionReducer } from '../../games/tabletop/scripted/logic/session';
import { saveSession } from '../../games/tabletop/scripted/logic/sessionStore';
import { DEFAULT_OPTIONS } from '../../games/tunetrace/logic/timelineOptions';
import { getDailyStorageKey, getTodayDateKey } from '../../games/wordle/logic/dailyKey';
import { storage, STORAGE_KEYS } from '../storage';

// Melodiq reads `window.location` at import time; the node test environment has no window.
vi.stubGlobal('window', { location: { search: '' } });

const { findEntry } = await import('./views');
const { CATALOG } = await import('./entries');
/** What the hub asks: is there a game to go on with? */
const saved = (id: string) => findEntry(id)?.hasSavedGame?.();
const after = (key: string, state: unknown, id: string) => {
  storage.setJson(key, state);
  return saved(id);
};

beforeEach(() => storage.clear());
afterAll(() => vi.unstubAllGlobals());

describe('hasSavedGame: a started and unfinished game on this device', () => {
  it('is false for every entry on a fresh device', () => {
    for (const e of CATALOG) expect(e.hasSavedGame?.() ?? false, e.id).toBe(false);
  });

  it('sudoku: from the first digit until the puzzle ends', () => {
    const { grid } = sudokuGenerator.generatePuzzle('easy');
    const state = { grid, hintsUsed: 0, isCompleted: false, isGameOver: false };
    const key = STORAGE_KEYS.SUDOKU_STATE;
    expect(after(key, state, 'sudoku')).toBe(false);
    const cell = grid.flat().find((c) => !c.isInitial)!;
    cell.value = cell.solution;
    expect(after(key, state, 'sudoku')).toBe(true);
    expect(after(key, { ...state, isGameOver: true }, 'sudoku')).toBe(false);
  });

  it('kniffel and knister: not for the empty sheet the page saves', () => {
    const kniffel = STORAGE_KEYS.KNIFFEL_CURRENT_GAME;
    expect(after(kniffel, INITIAL_KNIFFEL_STATE, 'kniffel')).toBe(false);
    const rolled = kniffelReducer(INITIAL_KNIFFEL_STATE, {
      type: 'ROLL_DICE',
      dice: [1, 1, 2, 3, 4],
    });
    expect(after(kniffel, rolled, 'kniffel')).toBe(true);
    expect(after(kniffel, { ...rolled, isGameOver: true }, 'kniffel')).toBe(false);

    const knister = STORAGE_KEYS.KNISTER_CURRENT_GAME;
    expect(after(knister, INITIAL_KNISTER_STATE, 'knister')).toBe(false);
    const roll = knisterLocalReducer(INITIAL_KNISTER_STATE, {
      type: 'ROLL_DICE',
      die1: 2,
      die2: 3,
    });
    expect(after(knister, roll, 'knister')).toBe(true);
    expect(after(knister, { ...roll, isGameOver: true }, 'knister')).toBe(false);
  });

  it('qwixx: any sheet of the table counts, a finished table does not', () => {
    const empty = createInitialSheet('A');
    const crossed = { ...empty, red: { ...empty.red, crossed: [2] } };
    const mine = STORAGE_KEYS.QWIXX_MY_SHEET;
    expect(after(mine, empty, 'qwixx')).toBe(false);
    expect(after(mine, crossed, 'qwixx')).toBe(true);
    expect(after(mine, { ...crossed, misses: 4 }, 'qwixx')).toBe(false);
    storage.setJson(mine, empty);
    const table = { activeIndex: 0, sheets: [empty, crossed] };
    expect(after(STORAGE_KEYS.QWIXX_LOCAL_TABLE, table, 'qwixx')).toBe(true);
    const closed = (color: 'red' | 'blue') => ({
      ...crossed,
      [color]: { crossed: [2], isLocked: true },
    });
    storage.setJson(mine, closed('blue'));
    const over = { activeIndex: 0, sheets: [empty, closed('red')] };
    expect(after(STORAGE_KEYS.QWIXX_LOCAL_TABLE, over, 'qwixx')).toBe(false);
  });

  it('darts: from the first throw until somebody won', () => {
    const key = STORAGE_KEYS.DARTS_GAME_STATE;
    const start = createInitialState(null, ['Ada', 'Bo']);
    expect(after(key, start, 'darts')).toBe(false);
    const throwData = { value: 20, multiplier: 1, score: 20 } as const;
    const thrown = dartsReducer(start, { type: 'addThrow', throwData });
    expect(after(key, thrown, 'darts')).toBe(true);
    expect(after(key, { ...thrown, winner: '1' }, 'darts')).toBe(false);
  });

  it('cards: the open score sheet, unless Schwimmen has a winner', () => {
    const key = STORAGE_KEYS.CARDS_CURRENT_GAME;
    const sheet = { gameId: 'schwimmen', players: ['A', 'B'] };
    expect(after(key, sheet, 'cards')).toBe(true);
    expect(after(key, { ...sheet, progress: { outcome: null } }, 'cards')).toBe(true);
    expect(after(key, { ...sheet, progress: { outcome: { kind: 'draw' } } }, 'cards')).toBe(false);
  });

  it('werewolf: until the game is over', () => {
    const key = STORAGE_KEYS.WEREWOLF_STATE;
    expect(after(key, { state: { phase: 'NIGHT', players: [] } }, 'werewolf')).toBe(true);
    expect(after(key, { state: { phase: 'GAME_OVER', players: [] } }, 'werewolf')).toBe(false);
  });

  it('tunetrace: a game with timelines from its first turn on', () => {
    const key = STORAGE_KEYS.TUNETRACE_TIMELINE_GAME;
    const song = { title: 'T', artist: 'A', year: '1980', youtubeId: 'x' };
    const turn = {
      phase: 'placing',
      mode: 'together',
      players: [{ id: '0', name: 'Ada' }],
      songs: [song],
      lives: 3,
      round: 1,
      played: ['x', 'y'],
      playerId: '0',
      song: { ...song, youtubeId: 'y' },
    };
    const game = { turn, deckIds: ['de'], names: ['Ada'], options: DEFAULT_OPTIONS };
    expect(after(key, game, 'tunetrace')).toBe(true);
    expect(after(key, { ...game, turn: { ...turn, phase: 'finished' } }, 'tunetrace')).toBe(false);
  });

  it("wordle: today's word with a guess", () => {
    const key = (day: Date) => getDailyStorageKey(i18n.language || 'de', getTodayDateKey(day));
    const state = { guesses: ['KATZE'], evaluations: [], status: 'playing' };
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    expect(after(key(yesterday), state, 'wordle')).toBe(false);
    expect(after(key(new Date()), state, 'wordle')).toBe(true);
    expect(after(key(new Date()), { ...state, status: 'won' }, 'wordle')).toBe(false);
  });

  it('Spieltisch card games: the match on this device, not one of a room', () => {
    const players = ['a', 'b', 'c'].map((id) => ({ id, name: id }));
    const action = { type: 'START', scriptId: 'skat', seed: 1, players } as const;
    const match = sessionReducer(emptySession('skat'), action);
    saveSession('ROOM1', match);
    expect(saved('skat')).toBe(false);
    saveSession('local', match);
    expect(saved('skat')).toBe(true);
    expect(saved('durak')).toBe(false);
    saveSession('local', emptySession('skat'));
    expect(saved('skat')).toBe(false);
  });

  it.each(['cabo', 'golf', 'schwimmen'])('%s: a finished match is no game to go on with', (id) => {
    const players = ['a', 'b'].map((p) => ({ id: p, name: p }));
    const start = { type: 'START', scriptId: id, seed: 1, players } as const;
    const match = sessionReducer(emptySession(id), start);
    const inPhase = (phase: string) => ({ ...match, game: { ...(match.game as object), phase } });
    saveSession('local', inPhase(id === 'golf' ? 'holeEnd' : 'roundEnd'));
    expect(saved(id)).toBe(true);
    saveSession('local', inPhase('matchEnd'));
    expect(saved(id)).toBe(false);
  });

  it('is false, not an error, for records nobody can read', () => {
    for (const junk of [{}, [], 7, 'x', { grid: 1 }, { state: null }, { players: [1] }]) {
      for (const [name, key] of Object.entries(STORAGE_KEYS)) {
        if (/STATE|GAME|ROUND|SHEET|TABLE$/.test(name)) storage.setJson(key, junk);
      }
      for (const e of CATALOG) expect(e.hasSavedGame?.() ?? false, e.id).toBe(false);
    }
  });
});
