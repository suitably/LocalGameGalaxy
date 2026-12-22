import { describe, expect, it } from 'vitest';
import { applyWordleRecord, displayedStreak, submitWordleGuess } from './wordleSubmit';
import type { WordleState, WordleStats } from './types';

const base = (over: Partial<WordleState> = {}): WordleState => ({
  targetWord: 'APFEL',
  guesses: [],
  evaluations: [],
  currentInput: '',
  status: 'playing',
  mode: 'practice',
  dateKey: '2026-01-01',
  invalidWordShake: false,
  message: null,
  ...over,
});

const emptyStats = (): WordleStats => ({
  played: 0,
  wins: 0,
  currentStreak: 0,
  maxStreak: 0,
  guessDistribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 },
  lastCompletedDate: undefined,
});

describe('submitWordleGuess', () => {
  it('rejects short input without record', () => {
    const r = submitWordleGuess(base({ currentInput: 'AB' }), false, 'de');
    expect(r.state.message).toBe('wordle.not_enough_letters');
    expect(r.state.invalidWordShake).toBe(true);
    expect(r.record).toBeNull();
  });

  it('ignores submit when not playing', () => {
    const s = base({ status: 'won' });
    expect(submitWordleGuess(s, false, 'de')).toEqual({ state: s, record: null });
  });

  it('a win returns a record and clears the input', () => {
    const r = submitWordleGuess(base({ currentInput: 'APFEL' }), false, 'de');
    expect(r.state.status).toBe('won');
    expect(r.state.currentInput).toBe('');
    expect(r.record).toMatchObject({ won: true, guessCount: 1, mode: 'practice' });
  });

  it('a wrong guess keeps playing without record', () => {
    const r = submitWordleGuess(base({ currentInput: 'BIRNE' }), false, 'de');
    expect(r.state.status).toBe('playing');
    expect(r.record).toBeNull();
  });

  it('the sixth wrong guess loses', () => {
    const g = ['BIRNE', 'BIRNE', 'BIRNE', 'BIRNE', 'BIRNE'];
    const r = submitWordleGuess(base({ guesses: g, currentInput: 'BIRNE' }), false, 'de');
    expect(r.state.status).toBe('lost');
    expect(r.record).toMatchObject({ won: false, guessCount: 6 });
  });

  it('is pure: repeated calls on the same state yield the same result and the same record', () => {
    const s = base({ currentInput: 'APFEL' });
    const a = submitWordleGuess(s, false, 'de');
    const b = submitWordleGuess(s, false, 'de');
    expect(b).toEqual(a);
    expect(s.guesses).toEqual([]);
  });
});

describe('second submit with the advanced state', () => {
  it('is a no-op and records nothing', () => {
    const first = submitWordleGuess(base({ currentInput: 'APFEL' }), false, 'de');
    expect(first.record).not.toBeNull();
    const second = submitWordleGuess(first.state, false, 'de');
    expect(second.record).toBeNull();
    expect(second.state).toBe(first.state);
  });
});

describe('applyWordleRecord', () => {
  it('counts a daily game once even when applied twice (StrictMode double invocation)', () => {
    const rec = { won: true, guessCount: 3, mode: 'daily' as const, dateKey: '2026-01-01' };
    const once = applyWordleRecord(emptyStats(), rec);
    const twice = applyWordleRecord(once, rec);
    expect(once.played).toBe(1);
    expect(twice).toBe(once);
  });

  const daily = (dateKey: string, won = true) => ({
    won,
    guessCount: 3,
    mode: 'daily' as const,
    dateKey,
  });

  it.each(['practice', 'duel'] as const)('ignores a %s game', (mode) => {
    const stats = emptyStats();
    expect(applyWordleRecord(stats, { ...daily('2026-01-01'), mode })).toBe(stats);
  });

  it('continues the streak from the day before, also across months and years', () => {
    let s = applyWordleRecord(emptyStats(), daily('2025-12-31'));
    s = applyWordleRecord(s, daily('2026-01-01'));
    expect(s.currentStreak).toBe(2);
    expect(s.maxStreak).toBe(2);
  });

  it('a skipped day restarts the streak', () => {
    let s = applyWordleRecord(emptyStats(), daily('2026-01-01'));
    s = applyWordleRecord(s, daily('2026-01-02'));
    s = applyWordleRecord(s, daily('2026-01-04'));
    expect(s.currentStreak).toBe(1);
    expect(s.maxStreak).toBe(2);
  });

  it('ignores a date earlier than the last completed one', () => {
    const s = applyWordleRecord(emptyStats(), daily('2026-01-05'));
    expect(applyWordleRecord(s, daily('2026-01-04'))).toBe(s);
  });
});

describe('displayedStreak', () => {
  const stats = { ...emptyStats(), currentStreak: 4, lastCompletedDate: '2026-02-28' };

  it('shows the streak on the completion day and the day after', () => {
    expect(displayedStreak(stats, '2026-02-28')).toBe(4);
    expect(displayedStreak(stats, '2026-03-01')).toBe(4);
  });

  it('shows 0 once a day was skipped or without a completed daily', () => {
    expect(displayedStreak(stats, '2026-03-02')).toBe(0);
    expect(displayedStreak({ ...stats, lastCompletedDate: undefined }, '2026-03-01')).toBe(0);
  });
});
