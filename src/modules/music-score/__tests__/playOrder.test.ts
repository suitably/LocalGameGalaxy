import { describe, it, expect } from 'vitest';
import { playOrder } from '../musicXmlBars';

describe('playOrder', () => {
  type Bar = Parameters<typeof playOrder>[0][number];
  const plain = (more: Partial<Bar> = {}): Bar => ({
    forward: false,
    backward: false,
    times: 2,
    endings: null,
    ...more,
  });
  const start = (more: Partial<Bar> = {}) => plain({ forward: true, ...more });
  /** An ending of one bar that repeats back. */
  const back = (endings: number[], times = 2) => plain({ endings, backward: true, times });
  const last = (...endings: number[]) => plain({ endings });
  /** Played bars, counted from 1 as in the score. */
  const played = (...bars: Bar[]) => playOrder(bars).map((i) => i + 1);

  it('writes out repeats with first and second endings', () => {
    const bars = [
      { forward: true, backward: false, times: 2, endings: null },
      { forward: false, backward: true, times: 2, endings: [1] },
      { forward: false, backward: false, times: 2, endings: [2] },
    ];
    expect(playOrder(bars)).toEqual([0, 1, 0, 2]);
  });

  it('plays a repeat three times when asked', () => {
    const bars = [
      { forward: false, backward: false, times: 2, endings: null },
      { forward: true, backward: true, times: 3, endings: null },
    ];
    expect(playOrder(bars)).toEqual([0, 1, 1, 1]);
  });

  describe('with more than two endings (#2683)', () => {
    it('plays each of three endings once', () => {
      expect(played(start(), back([1]), back([2]), last(3), plain())).toEqual([
        1, 2, 1, 3, 1, 4, 5,
      ]);
    });

    it('plays each of four endings once', () => {
      expect(played(start(), back([1]), back([2]), back([3]), last(4), plain())).toEqual([
        1, 2, 1, 3, 1, 4, 1, 5, 6,
      ]);
    });

    it('goes on after a last ending that closes with a repeat sign', () => {
      expect(played(start(), back([1]), back([2]), back([3]), plain())).toEqual([
        1, 2, 1, 3, 1, 4, 5,
      ]);
    });

    it('plays a shared "1, 2" ending twice, with and without a repeat count', () => {
      const expected = [1, 2, 1, 2, 1, 3, 4];
      expect(played(start(), back([1, 2]), last(3), plain())).toEqual(expected);
      expect(played(start(), back([1, 2], 3), last(3), plain())).toEqual(expected);
    });

    it('alternates endings "1, 3" and "2, 4"', () => {
      expect(played(start(), back([1, 3]), back([2, 4]), plain())).toEqual([
        1, 2, 1, 3, 1, 2, 1, 3, 4,
      ]);
    });

    it('repeats endings of several bars', () => {
      expect(
        played(start(), last(1), back([1]), last(2), back([2]), last(3), last(3), plain()),
      ).toEqual([1, 2, 3, 1, 4, 5, 1, 6, 7, 8]);
    });

    it('takes a repeat sign after the endings for all of them', () => {
      expect(played(start(), last(1), last(2), last(3), plain({ backward: true }))).toEqual([
        1, 2, 5, 1, 3, 5, 1, 4, 5,
      ]);
    });

    it('counts anew in the next section, with and without a repeat start', () => {
      const first = [start(), back([1]), back([2]), last(3)];
      const order = [1, 2, 1, 3, 1, 4, 5, 6, 5, 7, 5, 8];
      expect(played(...first, start(), back([1]), back([2]), last(3))).toEqual(order);
      expect(played(...first, plain(), back([1]), back([2]), last(3))).toEqual(order);
    });

    it('plays only the last ending after a D.S.', () => {
      const segno = start({ nav: { segno: '' } });
      const ds = plain({ nav: { dalsegno: '' } });
      const order = [1, 2, 1, 3, 1, 4, 5, 1, 4, 5];
      expect(played(segno, back([1]), back([2]), last(3), ds)).toEqual(order);
      expect(played(segno, back([1]), back([2]), back([3]), ds)).toEqual(order);
    });

    it('skips a lone first ending after a D.S.', () => {
      const segno = start({ nav: { segno: '' } });
      const ds = plain({ nav: { dalsegno: '' } });
      expect(played(segno, back([1]), ds)).toEqual([1, 2, 1, 3, 1, 3]);
    });
  });

  describe('with a repeat inside an ending (#2691)', () => {
    /** An ending of one bar with its own repeat start and repeat back. */
    const own = (endings: number[], times = 2) => start({ endings, backward: true, times });
    const segno = start({ nav: { segno: '' } });
    const ds = plain({ nav: { dalsegno: '' } });

    it('repeats a second ending of one bar', () => {
      expect(played(start(), back([1]), own([2]), plain())).toEqual([1, 2, 1, 3, 3, 4]);
      expect(played(start(), back([1]), own([2], 3), plain())).toEqual([1, 2, 1, 3, 3, 3, 4]);
    });

    it('repeats a second ending of several bars', () => {
      const open = start({ endings: [2] });
      expect(played(start(), back([1]), open, last(2), back([2]), plain())).toEqual([
        1, 2, 1, 3, 4, 5, 3, 4, 5, 6,
      ]);
    });

    it('repeats only a part of the second ending', () => {
      expect(played(start(), back([1]), last(2), own([2]), last(2), plain())).toEqual([
        1, 2, 1, 3, 4, 4, 5, 6,
      ]);
      expect(played(start(), back([1]), own([2]), own([2]), plain())).toEqual([
        1, 2, 1, 3, 3, 4, 4, 5,
      ]);
    });

    it('repeats beyond the bracket of the second ending', () => {
      const open = start({ endings: [2] });
      expect(played(start(), back([1]), open, plain(), plain({ backward: true }), plain())).toEqual(
        [1, 2, 1, 3, 4, 5, 3, 4, 5, 6],
      );
      // the section that starts in the bracket has endings of its own
      expect(played(start(), back([1]), open, plain(), back([1]), last(2), plain())).toEqual([
        1, 2, 1, 3, 4, 5, 3, 4, 6, 7,
      ]);
    });

    it('goes on with the third ending', () => {
      const order = [1, 2, 1, 3, 3, 1, 4, 5];
      expect(played(start(), back([1]), own([2]), last(3), plain())).toEqual(order);
      expect(played(start(), back([1]), own([2], 3), last(3), plain())).toEqual([
        1, 2, 1, 3, 3, 3, 1, 4, 5,
      ]);
      expect(played(start(), back([1]), own([2]), back([2]), last(3))).toEqual([
        1, 2, 1, 3, 3, 4, 1, 5,
      ]);
      expect(played(start(), back([1]), back([2]), own([3]), plain())).toEqual([
        1, 2, 1, 3, 1, 4, 4, 5,
      ]);
    });

    it('repeats a part of the first ending', () => {
      expect(played(start(), own([1]), back([1]), last(2), plain())).toEqual([1, 2, 2, 3, 1, 4, 5]);
      expect(played(start(), last(1), own([1]), last(2), plain())).toEqual([1, 2, 3, 3, 1, 4, 5]);
    });

    it('plays two repeats in a row inside the first ending', () => {
      expect(played(start(), own([1]), own([1]), back([1]), last(2), plain())).toEqual([
        1, 2, 2, 3, 3, 4, 1, 5, 6,
      ]);
    });

    it('goes on at the next repeat start when a first ending has no stop', () => {
      const open = start({ endings: [1] });
      // bar 3 still counts as the first ending, so it is left out like before #2691
      expect(played(start(), back([1]), last(1), open, back([1]), open, back([1]))).toEqual([
        1, 2, 1, 4, 5, 6, 7,
      ]);
    });

    it('still starts a new section at a first ending with a repeat start', () => {
      const order = [1, 2, 1, 3, 4, 5, 6];
      expect(played(start(), back([1]), back([2]), own([1]), last(2), plain())).toEqual(order);
      expect(played(start(), back([1]), last(2), own([1]), back([2]), plain())).toEqual(order);
    });

    it('counts anew after such an ending', () => {
      expect(played(start(), back([1]), own([2]), plain(), plain({ backward: true }))).toEqual([
        1, 2, 1, 3, 3, 4, 5, 4, 5,
      ]);
    });

    it('plays such an ending once after a D.S., and no other', () => {
      const order = [1, 2, 1, 3, 3, 4, 1, 3, 4];
      expect(played(segno, back([1]), own([2]), ds)).toEqual(order);
      expect(played(segno, back([1]), own([2], 3), ds)).toEqual([1, 2, 1, 3, 3, 3, 4, 1, 3, 4]);
      expect(played(segno, back([1]), own([2]), last(3), ds)).toEqual([
        1, 2, 1, 3, 3, 1, 4, 5, 1, 4, 5,
      ]);
    });

    it('plays on from a segno inside such an ending', () => {
      const inside = start({ endings: [2], backward: true, nav: { segno: '' } });
      expect(played(start(), back([1]), inside, ds)).toEqual([1, 2, 1, 3, 3, 4, 3, 4]);
      const later = plain({ endings: [2], backward: true, nav: { segno: '' } });
      const open = start({ endings: [2] });
      expect(played(start(), back([1]), open, later, ds)).toEqual([1, 2, 1, 3, 4, 3, 4, 5, 4, 5]);
    });
  });
});
