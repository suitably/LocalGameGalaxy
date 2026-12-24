import { describe, expect, it } from 'vitest';
import { isRunningRound, isSavedWhisperwordRound } from '../savedRound';
import type { WhisperwordAction, WhisperwordState } from '../types';
import { INITIAL_STATE, assignRoles, whisperwordReducer } from '../whisperword';

const actions: WhisperwordAction[] = [
  {
    type: 'start',
    players: assignRoles(['Ada', 'Ben', 'Cleo', 'Dan'], 1),
    settings: { difficulty: 'easy', forgerCount: 1, timerSeconds: 240 },
    options: ['lamp', 'river'],
  },
  { type: 'pickWord', word: 'river' },
  { type: 'nextReveal' },
  { type: 'nextReveal' },
  { type: 'nextReveal' },
  { type: 'clock', clock: { left: 200, paused: true } },
  { type: 'answer', answer: 'yes' },
  { type: 'solved' },
];
const steps = actions.reduce<WhisperwordState[]>(
  (all, action) => [...all, whisperwordReducer(all.at(-1)!, action)],
  [INITIAL_STATE],
);
const inPhase = (phase: WhisperwordState['phase']) => steps.find((s) => s.phase === phase)!;

describe('saved Whisperword round', () => {
  it('is accepted in every phase between setup and result', () => {
    for (const state of steps.slice(1)) {
      expect(isRunningRound(state)).toBe(true);
      expect(isSavedWhisperwordRound(JSON.parse(JSON.stringify(state)))).toBe(true);
    }
    expect(new Set(steps.map((s) => s.phase)).size).toBe(5);
  });

  it('is not kept in the setup or after the result', () => {
    const accuse = inPhase('accuse');
    const named = steps.flatMap((s) => (s.phase === 'accuse' ? s.players : []));
    const reader = named.find((p) => p.role === 'reader')!;
    const result = whisperwordReducer(accuse, { type: 'accuse', playerId: reader.id });
    for (const state of [INITIAL_STATE, result]) {
      expect(isRunningRound(state)).toBe(false);
      expect(isSavedWhisperwordRound(state)).toBe(false);
    }
  });

  it('is refused when something its phase shows is missing', () => {
    expect(isSavedWhisperwordRound(null)).toBe(false);
    expect(isSavedWhisperwordRound({ ...inPhase('pick'), options: undefined })).toBe(false);
    expect(isSavedWhisperwordRound({ ...inPhase('pick'), players: [] })).toBe(false);
    expect(isSavedWhisperwordRound({ ...inPhase('pick'), settings: null })).toBe(false);
    expect(isSavedWhisperwordRound({ ...inPhase('reveal'), index: 3 })).toBe(false);
    expect(isSavedWhisperwordRound({ ...inPhase('reveal'), word: 1 })).toBe(false);
    expect(isSavedWhisperwordRound({ ...inPhase('questions'), clock: undefined })).toBe(false);
    expect(isSavedWhisperwordRound({ ...inPhase('accuse'), end: 'never' })).toBe(false);
  });

  it('takes the clock only during the questions', () => {
    const pick = inPhase('pick');
    expect(whisperwordReducer(pick, { type: 'clock', clock: { left: 1, paused: false } })).toBe(
      pick,
    );
  });
});
