import { describe, expect, it } from 'vitest';
import { rankByScoreDesc, sortByScoreDesc } from './ranking';

describe('sortByScoreDesc', () => {
  it('orders highest first without mutating the input', () => {
    const input = [{ s: 1 }, { s: 3 }, { s: 2 }];
    const out = sortByScoreDesc(input, (x) => x.s);
    expect(out.map((x) => x.s)).toEqual([3, 2, 1]);
    expect(input.map((x) => x.s)).toEqual([1, 3, 2]);
  });

  it('keeps input order for ties', () => {
    const out = sortByScoreDesc(
      [
        { n: 'a', s: 2 },
        { n: 'b', s: 5 },
        { n: 'c', s: 2 },
      ],
      (x) => x.s,
    );
    expect(out.map((x) => x.n)).toEqual(['b', 'a', 'c']);
  });

  it('handles empty input', () => {
    expect(sortByScoreDesc([], () => 0)).toEqual([]);
  });
});

describe('rankByScoreDesc', () => {
  const places = (scores: number[]) => rankByScoreDesc(scores, (s) => s).map((r) => r.rank);

  it.each([
    ['no tie', [3, 9, 5], [1, 2, 3]],
    ['a tie for first place', [9, 9, 5], [1, 1, 3]],
    ['a tie further down', [9, 5, 5, 1], [1, 2, 2, 4]],
  ])('%s', (_, scores, expected) => {
    expect(places(scores)).toEqual(expected);
  });
});
