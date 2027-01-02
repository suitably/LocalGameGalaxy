import { describe, it, expect } from 'vitest';
import { parseMusicXml } from '../musicXml';
import { playOrder } from '../musicXmlBars';
import { BACKWARD, FORWARD, lyric, note, parse, score, sound, WHOLE } from './barScore';
import { parseXml } from './fixtures';

describe('multi-verse lyrics', () => {
  it('sings verse 1 on the first pass of a repeat and verse 2 on the second', () => {
    const song = parse([
      FORWARD +
        note('C', 2, lyric(1, 'Hel', 'begin') + lyric(2, 'Good', 'begin')) +
        note('D', 2, lyric(1, 'lo', 'end') + lyric(2, 'bye', 'end')) +
        BACKWARD,
      note('E', 4, lyric(1, 'end')),
    ]);
    const notes = song.parts[0].notes.map((n) => [n.t, n.syl]);
    expect(notes).toEqual([
      [0, 'Hel-'],
      [2, 'lo'],
      [4, 'Good-'],
      [6, 'bye'],
      [8, 'end'],
    ]);
  });

  it('repeats a chorus written once and leaves verse-2-only notes silent in verse 1', () => {
    const song = parse([
      FORWARD + note('C', 2, lyric(1, 'la')) + note('D', 2, lyric(1, 'la')) + BACKWARD,
      FORWARD + note('E', 2, lyric(1, 'one')) + note('F', 2, lyric(2, 'and')) + BACKWARD,
    ]);
    expect(song.parts[0].notes.map((n) => n.syl ?? '')).toEqual([
      'la',
      'la',
      'la',
      'la',
      'one',
      '',
      '',
      'and',
    ]);
  });
});

describe('D.C. / D.S. / coda / fine navigation', () => {
  it('plays D.S. al Coda in the expected bar order', () => {
    const song = parse([
      WHOLE,
      '<direction><direction-type><segno/></direction-type><sound segno="segno"/></direction>' +
        WHOLE,
      WHOLE +
        '<direction><direction-type><words>To Coda</words></direction-type><sound tocoda="coda"/></direction>',
      WHOLE,
      WHOLE +
        '<direction><direction-type><words>D.S. al Coda</words></direction-type><sound dalsegno="segno"/></direction>',
      '<direction><direction-type><coda/></direction-type><sound coda="coda"/></direction>' + WHOLE,
    ]);
    expect(song.measureNumbers).toEqual([1, 2, 3, 4, 5, 2, 3, 6]);
    expect(song.end).toBe(32);
    expect(song.parts[0].notes).toHaveLength(8);
  });

  it('plays D.C. al Fine without taking the repeat again', () => {
    const song = parse([
      FORWARD + WHOLE,
      WHOLE + sound('fine="yes"') + BACKWARD,
      WHOLE + sound('dacapo="yes"'),
    ]);
    expect(song.measureNumbers).toEqual([1, 2, 1, 2, 3, 1, 2]);
  });

  it('reads plain "D.C." / "Fine" words when the score has no <sound> marks', () => {
    const words = (w: string) =>
      `<direction><direction-type><words>${w}</words></direction-type></direction>`;
    const song = parse([WHOLE + words('Fine'), WHOLE + words('D.C. al Fine')]);
    expect(song.measureNumbers).toEqual([1, 2, 1]);
  });

  it('plays through to the end after a D.S., takes only the final ending, and ignores a D.S. without segno', () => {
    const bars = [
      { forward: true, backward: false, times: 2, endings: null, nav: { segno: '' } },
      { forward: false, backward: true, times: 2, endings: [1] },
      { forward: false, backward: false, times: 2, endings: [2] },
      { forward: false, backward: false, times: 2, endings: null, nav: { dalsegno: '' } },
    ];
    expect(playOrder(bars)).toEqual([0, 1, 0, 2, 3, 0, 2, 3]);
    const noSegno = bars.map((b) => ({ ...b, nav: b.nav?.dalsegno !== undefined ? b.nav : null }));
    expect(playOrder(noSegno)).toEqual([0, 1, 0, 2, 3]);
  });
});

/** A whole note under an ending bracket; `number` is the attribute as written, null leaves it out. */
const ending = (number: string | null, { back = false, after = '' } = {}) => {
  const attr = number === null ? '' : ` number="${number}"`;
  return (
    `<barline location="left"><ending${attr} type="start"/></barline>${WHOLE}${after}` +
    `<barline location="right"><ending${attr} type="stop"/>${back ? '<repeat direction="backward"/>' : ''}</barline>`
  );
};
const played = (measures: string[]) => parse(measures).measureNumbers;

describe('ending brackets without a plain number (#2692)', () => {
  const first = ending('1', { back: true });

  it.each([
    ['a blank', ' '],
    ['an empty', ''],
    ['no', null],
    ['an unreadable', 'last'],
  ])('plays a bracket with %s number after the first ending', (_, number) => {
    expect(played([FORWARD + WHOLE, first, ending(number), WHOLE])).toEqual([1, 2, 1, 3, 4]);
  });

  it('counts on when no bracket has a number', () => {
    const blank = ending(' ', { back: true });
    expect(played([FORWARD + WHOLE, blank, blank, ending(' '), WHOLE])).toEqual([
      1, 2, 1, 3, 1, 4, 5,
    ]);
  });

  it('counts on from all brackets of the group, not only from the one before', () => {
    const song = [FORWARD + WHOLE, ending('1, 3', { back: true }), ending('2', { back: true })];
    expect(played([...song, ending(' '), WHOLE])).toEqual([1, 2, 1, 3, 1, 2, 1, 4, 5]);
  });

  it('takes the pass that the brackets before it leave free', () => {
    const song = [FORWARD + WHOLE, ending('1, 3', { back: true })];
    expect(played([...song, ending(' ', { back: true }), ending('4'), WHOLE])).toEqual([
      1, 2, 1, 3, 1, 2, 1, 4, 5,
    ]);
    expect(played([...song, ending(' '), WHOLE])).toEqual([1, 2, 1, 3, 4]);
  });

  it.each(['dacapo="yes"', 'dalsegno="segno"'])(
    'plays the bracket after a first ending that jumps back with %s',
    (jump) => {
      const start = sound('segno="segno"') + WHOLE;
      const song = [start, ending('1', { after: sound(jump) }), ending(' '), WHOLE];
      expect(played(song)).toEqual([1, 2, 1, 3, 4]);
    },
  );

  it('keeps the number for every bar under the bracket', () => {
    const open = '<barline location="left"><ending number=" " type="start"/></barline>' + WHOLE;
    const close =
      WHOLE + '<barline location="right"><ending number=" " type="discontinue"/></barline>';
    expect(played([FORWARD + WHOLE, first, open, close, WHOLE])).toEqual([1, 2, 1, 3, 4, 5]);
  });

  it('plays the bracket in the same pass when the one before it does not repeat back', () => {
    const song = [FORWARD + WHOLE, first, ending('2'), ending(' '), WHOLE];
    expect(played(song)).toEqual([1, 2, 1, 3, 4, 5]);
    expect(played([WHOLE, ending(' '), ending(' '), WHOLE])).toEqual([1, 2, 3, 4]);
  });

  it('plays a repeat of its own inside the bracket (#2691)', () => {
    const second = FORWARD + ending(' ', { back: true });
    expect(played([FORWARD + WHOLE, first, second, WHOLE])).toEqual([1, 2, 1, 3, 3, 4]);
  });

  it('starts again at 1 in the next group', () => {
    const song = [FORWARD + WHOLE, first, ending('2')];
    const again = [WHOLE, ending(' ', { back: true }), ending(' ')];
    expect(played([...song, ...again])).toEqual([1, 2, 1, 3, 4, 5, 4, 6]);
  });

  it('plays the bracket as the final ending after a D.C.', () => {
    const song = [FORWARD + WHOLE, first, ending(' '), WHOLE + sound('dacapo="yes"')];
    expect(played(song)).toEqual([1, 2, 1, 3, 4, 1, 3, 4]);
    const inside = [FORWARD + WHOLE, first, ending(' ', { after: sound('dacapo="yes"') })];
    expect(played(inside)).toEqual([1, 2, 1, 3, 1, 3]);
  });

  it.each(['1-3', '1.–3.', '1 - 2, 3'])('reads the range "%s"', (number) => {
    const song = [FORWARD + WHOLE, ending(number, { back: true }), ending('4'), WHOLE];
    expect(played(song)).toEqual([1, 2, 1, 2, 1, 2, 1, 3, 4]);
  });
});

describe('<harmony> chord symbols', () => {
  const harmony = (inner: string) => `<harmony>${inner}</harmony>`;
  const song = parseMusicXml(
    score(
      [
        FORWARD +
          harmony('<root><root-step>C</root-step></root><kind>major</kind>') +
          note('C', 4) +
          harmony(
            '<root><root-step>G</root-step></root><kind>dominant</kind><bass><bass-step>B</bass-step></bass>',
          ) +
          harmony(
            '<root><root-step>F</root-step><root-alter>1</root-alter></root><kind text="m7">minor-seventh</kind><offset>1</offset>',
          ) +
          note('D', 4) +
          BACKWARD,
        harmony('<kind>none</kind>') + note('C', 8),
      ],
      2,
    ),
    'chords.musicxml',
    parseXml,
  );

  it('yields chord symbols at the right beats, repeats written out', () => {
    expect(song.chords?.map((c) => [c.t, c.symbol])).toEqual([
      [0, 'C'],
      [2, 'G7/B'],
      [2.5, 'F#m7'],
      [4, 'C'],
      [6, 'G7/B'],
      [6.5, 'F#m7'],
      [8, 'N.C.'],
    ]);
  });

  it('keeps root, bass and kind for chord / strum modes', () => {
    expect(song.chords?.[1]).toEqual({ t: 2, symbol: 'G7/B', root: 7, bass: 11, kind: 'dominant' });
    expect(song.chords?.[6]).toMatchObject({ root: null, kind: 'none' });
  });

  it('leaves chords out of songs without <harmony>', () => {
    expect(parse([WHOLE]).chords).toBeUndefined();
  });
});

describe('repeat inside an ending (#2691)', () => {
  it('plays a second ending that has its own repeat start', () => {
    const ending = (n: number, before: string, after: string) =>
      `<barline location="left"><ending number="${n}" type="start"/>${before}</barline>${WHOLE}` +
      `<barline location="right"><ending number="${n}" type="stop"/>${after}</barline>`;
    const back = '<repeat direction="backward"/>';
    const song = parse([
      FORWARD + WHOLE,
      ending(1, '', back),
      ending(2, '<repeat direction="forward"/>', back),
      WHOLE,
    ]);
    expect(song.measureNumbers).toEqual([1, 2, 1, 3, 3, 4]);
    expect(song.measureStarts).toEqual([0, 4, 8, 12, 16, 20]);
  });
});
