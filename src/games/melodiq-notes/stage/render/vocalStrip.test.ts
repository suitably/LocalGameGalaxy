import { describe, expect, it } from 'vitest';
import { piecePalette } from '../../../../lib/themeTokens';
import type { VocalLane } from '../logic/vocalLane';
import type { Ctx } from './common';
import { drawVocalStrip } from './vocalStrip';

const CHAR_W = 10;
const WIDTH = 400;

/** One syllable per beat, in one line. */
function laneOf(syllables: string[]): VocalLane {
  const notes = syllables.map((syl, t) => ({ t, dur: 1, pitch: 60, syl }));
  return { notes, lines: [{ start: 0, end: notes.length, notes }], lo: 58, hi: 62 };
}

/**
 * Draws the strip on a context whose letters are all `CHAR_W` wide. Returns what is left on the
 * screen of the sung colour, as distances from the left edge of the line, and the strings drawn.
 * It does not shape letters: how a browser joins and orders them inside one string is not covered.
 */
function draw(syllables: string[], beat: number) {
  const texts: { text: string; dir: string; from: number; to: number }[] = [];
  const sung: [number, number][] = [];
  const state = { fillStyle: '', direction: 'ltr' };
  const stack: { clip: [number, number]; fillStyle: string; direction: string }[] = [];
  let clip: [number, number] = [-Infinity, Infinity];
  let rect: [number, number] = clip;
  const width = (text: string) => text.replace(/\u200d/g, '').length * CHAR_W;
  const g = Object.assign(state, {
    fillRect: () => {},
    beginPath: () => {},
    save: () => stack.push({ ...state, clip }),
    restore: () => {
      const last = stack.pop()!;
      clip = last.clip;
      state.fillStyle = last.fillStyle;
      state.direction = last.direction;
    },
    rect: (x: number, _y: number, w: number) => (rect = [x, x + w]),
    clip: () => (clip = [Math.max(clip[0], rect[0]), Math.min(clip[1], rect[1])]),
    measureText: (text: string) => ({ width: width(text) }),
    fillText: (text: string, x: number) => {
      const from = Math.max(x, clip[0]);
      const to = Math.min(x + width(text), clip[1]);
      if (to <= from) return;
      texts.push({ text, dir: state.direction, from, to });
      if (state.fillStyle === piecePalette.pink) sung.push([from, to]);
    },
  }) as unknown as Ctx;
  drawVocalStrip(g, laneOf(syllables), beat, WIDTH, 72);

  const left = Math.min(...texts.map((t) => t.from));
  const areas: [number, number][] = [];
  for (const [from, to] of sung.sort((a, b) => a[0] - b[0])) {
    const last = areas[areas.length - 1];
    if (last && from - left <= last[1]) last[1] = Math.max(last[1], to - left);
    else areas.push([from - left, to - left]);
  }
  return { areas, texts };
}

const HEBREW = ['ירו-', 'שלים', 'של', 'זהב']; // drawn as 3 + 5 + 3 + 4 letters and spaces

describe('drawVocalStrip', () => {
  it('sings an English line from left to right', () => {
    const line = ['Hel-', 'lo', 'world'];
    expect(draw(line, 1).areas).toEqual([[0, 30]]);
    expect(draw(line, 1.5).areas).toEqual([[0, 45]]);
  });

  it('sings a Hebrew line from right to left', () => {
    expect(draw(HEBREW, 1).areas).toEqual([[120, 150]]);
    expect(draw(HEBREW, 2).areas).toEqual([[70, 150]]);
  });

  it('fills the active syllable of a Hebrew line from its right edge', () => {
    expect(draw(HEBREW, 0.5).areas).toEqual([[135, 150]]);
  });

  it('keeps a quote in the other direction in its own order', () => {
    // on the screen: " <- עברית" on the right, "rock roll" to its left, read from left to right
    const line = ['שיר', 'rock', 'roll', 'יפה'];
    expect(draw(line, 1).areas).toEqual([[140, 180]]);
    expect(draw(line, 2).areas[0]).toEqual([50, 100]);
  });

  it('draws the syllables of an Arabic word as one string, so its letters join', () => {
    const { texts } = draw(['حبي-', 'بي'], 1);
    expect(new Set(texts.map((t) => t.text))).toEqual(new Set(['حبيبي ']));
    expect(new Set(texts.map((t) => t.dir))).toEqual(new Set(['rtl']));
  });
});
