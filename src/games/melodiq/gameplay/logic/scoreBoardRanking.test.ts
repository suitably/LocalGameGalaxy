import { describe, expect, it } from 'vitest';
import type { UserProfile } from '../../types';
import {
  buildHistoricalRanking,
  isOnScoreBoard,
  pickResults,
  rankSession,
  toScoreBoardRow,
  type ScoreBoardPlayer,
} from './scoreBoardRanking';

const player = (
  name: string,
  score: number,
  history: ScoreBoardPlayer['history'] = [],
): ScoreBoardPlayer => ({
  config: { id: name, name, hue: 120 } as UserProfile,
  score,
  history,
  isNewRecord: false,
});

describe('rankSession', () => {
  it('sorts by score without mutating the input', () => {
    const input = [player('a', 10), player('b', 30), player('c', 20)];
    expect(rankSession(input).map((p) => p.config.name)).toEqual(['b', 'c', 'a']);
    expect(input[0].config.name).toBe('a');
  });
});

describe('buildHistoricalRanking', () => {
  it('merges histories and sorts best first', () => {
    const ranking = buildHistoricalRanking([
      player('a', 0, [
        { score: 100, date: '2026-01-01' },
        { score: 300, date: '2026-01-02' },
      ]),
      player('b', 0, [{ score: 200, date: '2026-01-03' }]),
    ]);
    expect(ranking.map((e) => e.score)).toEqual([300, 200, 100]);
  });

  it('uses the current score when a player has no history', () => {
    const now = new Date('2026-05-05T10:00:00Z');
    const ranking = buildHistoricalRanking([player('a', 42)], now);
    expect(ranking).toEqual([{ name: 'a', score: 42, date: now.toISOString(), hue: 120 }]);
  });

  it('caps the list at 50 entries', () => {
    const history = Array.from({ length: 80 }, (_, i) => ({ score: i, date: '2026-01-01' }));
    expect(buildHistoricalRanking([player('a', 0, history)])).toHaveLength(50);
  });
});

describe('isOnScoreBoard', () => {
  it('leaves out a watching phone without points (#1270)', () => {
    expect(isOnScoreBoard({ isRemote: true, hidePitch: true }, 0)).toBe(false);
  });

  it('keeps a phone that sang before its mic went off, and every singer with 0 points', () => {
    expect(isOnScoreBoard({ isRemote: true, hidePitch: true }, 120)).toBe(true);
    expect(isOnScoreBoard({ isRemote: true, hidePitch: false }, 0)).toBe(true);
    // A local profile may hide its pitch lane and still sings
    expect(isOnScoreBoard({ isRemote: false, hidePitch: true }, 0)).toBe(true);
  });
});

describe('toScoreBoardRow', () => {
  it('copies config and score, carries isRemote and has no history', () => {
    const p = { config: { id: 'a', name: 'A', hue: 1, isRemote: true } as UserProfile, score: 7 };
    expect(toScoreBoardRow(p)).toEqual({
      config: p.config,
      score: 7,
      history: [],
      isNewRecord: false,
      isRemote: true,
    });
  });

  it('takes an explicit score', () => {
    expect(toScoreBoardRow(player('a', 1), 9).score).toBe(9);
  });
});

describe('pickResults', () => {
  const own = [player('own', 1, [{ score: 1, date: 'd' }])];
  const hosted = [player('host', 5, [{ score: 5, date: 'd' }])];
  const fallback = [player('live', 3)];

  it('a host prefers its own results', () => {
    expect(pickResults({ isPassive: false, results: own, passiveResults: hosted }, fallback)).toBe(
      own,
    );
  });

  it('a passive screen prefers the results the host sent', () => {
    expect(pickResults({ isPassive: true, results: own, passiveResults: hosted }, fallback)).toBe(
      hosted,
    );
  });

  it('falls back to the other source, then to live scores', () => {
    expect(pickResults({ isPassive: true, results: own }, fallback)).toBe(own);
    expect(pickResults({ isPassive: false, results: [], passiveResults: hosted }, fallback)).toBe(
      hosted,
    );
    expect(pickResults({ isPassive: true, results: [], passiveResults: [] }, fallback)).toBe(
      fallback,
    );
  });
});
