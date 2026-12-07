import { describe, expect, it } from 'vitest';
import { isFreshBest, practiceBests, practiceSpeeds } from '../practiceBests';
import type { SongResult } from '../songResults';

const entry = (player: string | null, speed: number, accuracy: number, at: number): SongResult => ({
  songKey: 'k1',
  title: 'Ode',
  player,
  seat: 2,
  partName: 'Piano',
  inst: 'keyboard',
  score: Math.round(accuracy * 1000),
  accuracy,
  stars: 0,
  maxCombo: 3,
  mode: 'practice',
  speed,
  at,
});

describe('practice bests (#899)', () => {
  const stored = [
    entry('Ann', 0.75, 0.6, 5),
    entry('Ann', 0.5, 0.9, 2),
    { ...entry('Ann', 1, 0.8, 9), mode: 'perform' as const },
    entry('Bo', 0.25, 0.7, 7),
    { ...entry('Bo', 0.5, 0.95, 8), songKey: 'k2' },
    entry(null, 0.6, 0.5, 1),
  ];

  it('groups a song’s practice bests by player, slowest speed first, latest player first', () => {
    const rows = practiceBests(stored, 'k1');
    expect(rows.map((r) => [r.key, r.latest.at, r.bests.map((b) => b.speed)])).toEqual([
      ['name:bo', 7, [0.25]],
      ['name:ann', 5, [0.5, 0.75]],
      ['seat:2', 1, [0.6]],
    ]);
    expect(practiceBests(stored, 'none')).toEqual([]);
  });

  it('lists every practised speed once as a column', () => {
    expect(practiceSpeeds(practiceBests(stored, 'k1'))).toEqual([25, 50, 60, 75]);
  });

  it('marks a best the run just set or tied, not an older one', () => {
    const best = entry('Ann', 0.5, 0.9, 2);
    expect(isFreshBest(best, [entry('ann', 0.5, 0.9, 10)])).toBe(true);
    expect(isFreshBest(best, [entry('Ann', 0.5, 0.8, 10)])).toBe(false);
    expect(isFreshBest(best, [entry('Ann', 0.75, 0.9, 10)])).toBe(false);
    expect(isFreshBest(best, [{ ...best, mode: 'perform' }])).toBe(false);
  });
});
