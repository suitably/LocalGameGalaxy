import { describe, it, expect } from 'vitest';
import {
  afterPass,
  ladderBar,
  ladderSpeed,
  nextBar,
  passScore,
  PASSES_PER_STEP,
  startLadder,
  stepAt,
  weakBars,
  type Ladder,
} from '../practiceLadder';

/** `n` passes at `score`, each at the ladder's own speed. */
const passes = (l: Ladder, score: number, n: number) => {
  let cur = l;
  let outcome = '';
  for (let i = 0; i < n; i++) ({ ladder: cur, outcome } = afterPass(cur, score, ladderSpeed(cur)));
  return { ladder: cur, outcome };
};

describe('practice ladder (#638)', () => {
  it('lists weak bars weakest first and starts with the picked one', () => {
    const scores = [1, 0.5, null, 0.8, 0.96, 0.2];
    expect(weakBars(scores)).toEqual([5, 1, 3]);
    const l = startLadder(scores, 3)!;
    expect(l.bars).toEqual([3, 5, 1]);
    expect(ladderBar(l)).toBe(3);
    expect(ladderSpeed(l)).toBe(0.25);
    expect(startLadder([1, 0.99, null])).toBeNull();
  });

  it('climbs 25 → 50 → 75 → 100 % after three good passes each; a weak pass restarts the count', () => {
    const l = startLadder([0.5])!;
    expect(afterPass(l, 0.95, 0.25).outcome).toBe('again');
    const broken = passes(afterPass(passes(l, 0.95, 2).ladder, 0.5, 0.25).ladder, 0.95, 2);
    expect(broken.outcome).toBe('again');
    let cur = l;
    for (const speed of [0.5, 0.75, 1]) {
      const r = passes(cur, 0.9, PASSES_PER_STEP);
      expect(r.outcome).toBe('faster');
      expect(ladderSpeed(r.ladder)).toBe(speed);
      cur = r.ladder;
    }
    expect(passes(cur, 0.9, PASSES_PER_STEP).outcome).toBe('bar_done');
  });

  it('counts a pass for the speed it was played at, so a speed set by hand moves the ladder', () => {
    const at75 = { ...startLadder([0.5])!, step: 2, streak: 2 };
    const slower = afterPass(at75, 1, 0.25);
    expect(slower.ladder.step).toBe(0);
    expect(slower.ladder.streak).toBe(1);
    expect(afterPass(at75, 1, 0.75).outcome).toBe('faster');
    expect(afterPass(at75, 1, 0.6).ladder).toMatchObject({ step: 1, streak: 1 });
    const ignored = afterPass(at75, 1, 0.2);
    expect(ignored.outcome).toBe('again');
    expect(ignored.ladder).toBe(at75);
    expect([0.2, 0.25, 0.49, 0.5, 1.25].map(stepAt)).toEqual([-1, 0, 0, 1, 3]);
  });

  it('goes on with the next weak bar at 25 %, then ends', () => {
    const l = startLadder([0.5, 0.4])!;
    const second = nextBar({ ...l, step: 2, streak: 3 })!;
    expect(ladderBar(l)).toBe(1); // weakest first
    expect(ladderBar(second)).toBe(0);
    expect(ladderSpeed(second)).toBe(0.25);
    expect(second.streak).toBe(0);
    expect(nextBar(second)).toBeNull();
  });

  it('scores a pass over the looped sections; no notes counts as right', () => {
    const s = (weight: number, count: number) => ({ weight, count, errors: 0 });
    expect(passScore([s(0, 0), s(1, 1), s(0.5, 1)], 1, 2)).toBeCloseTo(0.75);
    expect(passScore([s(0, 0), s(0, 0)], 0, 1)).toBe(1);
  });
});
