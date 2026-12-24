import { describe, expect, it } from 'vitest';
import type { StagePlayer } from '../engine/types';
import type { Ctx } from './common';
import { drawKeys } from './keysView';
import type { ViewContext } from './view';

/** The texts written on the keyboard of a player whose part spans C4–C5. */
function labels(view: Pick<ViewContext, 'isFocus' | 'keyLetters'>) {
  const texts: string[] = [];
  const g = new Proxy(
    {},
    {
      get: (_, key) => {
        if (key === 'fillText') return (text: string) => texts.push(text);
        if (key === 'createLinearGradient') return () => ({ addColorStop: () => {} });
        return () => {};
      },
      set: () => true,
    },
  ) as Ctx;
  const p = {
    instrument: { kind: 'keys', color: '#888888' },
    notes: [],
    pending: [],
    maxDur: 1,
    octaveBase: 60,
    range: { lo: 60, hi: 72, median: 66 },
    pressed: new Set<number>(),
  } as unknown as StagePlayer;
  drawKeys({
    ...view,
    g,
    p,
    song: { measureStarts: [] },
    w: 360,
    h: 400,
    beat: 0,
    idle: false,
  } as unknown as ViewContext);
  return texts;
}

describe('the names on the keys', () => {
  it('are the computer keys where a keyboard plays', () => {
    expect(labels({ isFocus: true, keyLetters: true })).toEqual(expect.arrayContaining(['A', 'K']));
  });

  it('are the notes on a touch device (#1379)', () => {
    const texts = labels({ isFocus: true, keyLetters: false });
    expect(texts).toEqual(expect.arrayContaining(['C4', 'D', 'E', 'F', 'G', 'A', 'B']));
    expect(texts).not.toContain('K');
  });

  it('are left out for a player who is not highlighted', () => {
    expect(labels({ isFocus: false, keyLetters: false })).not.toContain('D');
  });
});
