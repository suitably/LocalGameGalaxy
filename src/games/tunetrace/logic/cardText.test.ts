import { describe, expect, it } from 'vitest';
import {
  bestCardText,
  findTextArea,
  isComplete,
  readCardText,
  type ReadLine,
  type ReadWord,
} from './cardText';

/** A line of words that are 20 wide per letter, `slope` pixels lower per pixel to the right. */
function line(
  text: string,
  x: number,
  y: number,
  { size = 40, confidence = 90, slope = 0 } = {},
): ReadLine {
  let left = x;
  const words = text.split(' ').map((word): ReadWord => {
    const x0 = left;
    const y0 = y + (x0 - x) * slope;
    left += word.length * 20 + 10;
    return { text: word, confidence, bbox: { x0, y0, x1: left - 10, y1: y0 + size } };
  });
  const x1 = left - 10;
  const y1 = y + (x1 - x) * slope;
  return {
    text,
    confidence,
    words,
    bbox: { x0: x, y0: y, x1, y1: y1 + size },
    baseline: { x0: x, y0: y + size, x1, y1: y1 + size },
  };
}

describe('readCardText', () => {
  it('takes the artist from above the year and the title from below', () => {
    const lines = [
      line('Paper Lanterns', 100, 700),
      line('The Tin Harbour', 100, 100),
      line('1984', 100, 350, { size: 150 }),
    ];
    expect(readCardText(lines)).toEqual({
      title: 'Paper Lanterns',
      artist: 'The Tin Harbour',
      year: '1984',
    });
  });

  it('parts title and artist at the widest gap when the year is not between them', () => {
    const names = [
      line('Come Back to the', 100, 300),
      line('Lighthouse', 100, 350),
      line('Lena Vaughn', 100, 460),
    ];
    const read = { title: 'Come Back to the Lighthouse', artist: 'Lena Vaughn' };
    expect(readCardText([line('2004', 100, 50, { size: 150 }), ...names])).toEqual({
      ...read,
      year: '2004',
    });
    expect(readCardText(names)).toEqual({ ...read, year: '' });
  });

  it('prefers the largest year and leaves a year in the title alone', () => {
    const lines = [
      line('Plastic Orchard', 100, 100),
      line('1977', 100, 300, { size: 150 }),
      line('1999 Reasons', 100, 700),
    ];
    expect(readCardText(lines)).toMatchObject({ title: '1999 Reasons', year: '1977' });
  });

  it('takes no other number for a year', () => {
    expect(readCardText([line('19845 1850 2100', 100, 100)]).year).toBe('');
  });

  it('puts the torn pieces of a tilted line in order', () => {
    // The right part is higher, so it comes first from top to bottom.
    const lines = [line('Bicycle', 330, 92), line('Little Red', 100, 100), line('Otto', 100, 300)];
    expect(readCardText(lines)).toMatchObject({ title: 'Little Red Bicycle', artist: 'Otto' });
  });

  it('ignores what is hardly readable, and signs without letters', () => {
    const lines = [
      line('Neon Garden', 100, 100),
      line('xq', 100, 200, { confidence: 20 }),
      line('= |', 100, 250),
      line('ab', 100, 300, { confidence: 40 }),
      line('Vyla', 100, 400),
    ];
    expect(readCardText(lines)).toMatchObject({ title: 'Neon Garden', artist: 'Vyla' });
  });

  it('finds nothing in an empty photo', () => {
    expect(readCardText([])).toEqual({ title: '', artist: '', year: '' });
  });
});

describe('findTextArea', () => {
  it('is a square around the readable words with a margin', () => {
    const noise = line('zz', 900, 900, { confidence: 30 });
    const area = findTextArea([line('Neon', 100, 200), line('Vyla', 100, 400), noise]);
    expect(area).toEqual({ x: 140, y: 320, size: 240 + 80, angle: 0 });
  });

  it('knows how the card is turned', () => {
    const lines = [
      line('Paper Lanterns', 100, 100, { slope: 0.1 }),
      line('Harbour', 100, 300, { slope: 0.1 }),
      line('oddly', 100, 500, { slope: -0.3 }),
    ];
    expect(findTextArea(lines)?.angle).toBeCloseTo(Math.atan(0.1));
  });

  it('is null without a readable word', () => {
    expect(findTextArea([])).toBeNull();
    expect(findTextArea([line('ab', 0, 0, { confidence: 40 })])).toBeNull();
  });
});

it('keeps the fullest reading and takes a missing year from another one', () => {
  const names = { title: 'Neon Garden', artist: 'Vyla', year: '' };
  const onlyYear = { title: '', artist: '', year: '1984' };
  expect(isComplete(names)).toBe(false);
  const best = bestCardText([onlyYear, names]);
  expect(best).toEqual({ ...names, year: '1984' });
  expect(isComplete(best)).toBe(true);
  expect(bestCardText([names]).year).toBe('');
});
