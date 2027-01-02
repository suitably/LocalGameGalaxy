import { describe, expect, it } from 'vitest';
import { parseUltraStarTxt, scoreToSungSong, ultraStarToScore } from '..';

const HEADERS = ['#TITLE:a', '#ARTIST:b', '#BPM:200', '#GAP:0', '#P1:Anna', '#P2:Ben'];
const txt = (...lines: string[]) => [...HEADERS, ...lines, 'E'].join('\n');

/** What Melodiq sings: every part as `name: syllables`, `/` for a line break. */
const sung = (content: string) => {
  const { song, marks } = ultraStarToScore(parseUltraStarTxt(content));
  return scoreToSungSong(song, marks).tracks.map(
    (t) => `${t.name}: ${t.notes.map((n) => (n.type === '-' ? '/' : n.text.trim())).join(' ')}`,
  );
};
const beats = (content: string) =>
  parseUltraStarTxt(content).tracks.map((t) => t.notes.map((n) => [n.start, n.duration]));

describe('duet lines for both singers, `P 3` (#2686)', () => {
  it.each(['P 3', 'P3', 'P3 '])('gives the lines after "%s" to both singers', (marker) => {
    expect(sung(txt('P 1', ': 0 4 0 one', 'P 2', ': 8 4 0 two', marker, ': 16 4 0 both'))).toEqual([
      'Anna: one / both',
      'Ben: two / both',
    ]);
  });

  it('keeps a common line whole when a break of the singer lies within it', () => {
    const song = txt(
      ...['P 1', ': 0 4 0 one', '- 50', ': 100 4 0 three'],
      ...['P 2', ': 8 4 0 two'],
      ...['P 3', ': 40 4 0 all', ': 48 4 0  of', ': 56 4 0  us', '- 62'],
    );
    expect(sung(song)).toEqual(['Anna: one / all of us / three', 'Ben: two / all of us /']);
  });

  it('keeps line breaks of common lines in both parts and goes back to one singer', () => {
    const song = txt('P3', ': 0 4 0 all', '- 6', 'P1', ': 8 4 0 one', '- 14', 'P2', ': 16 4 0 two');
    expect(sung(song)).toEqual(['Anna: all / one /', 'Ben: all / two']);
  });

  it('rescales common lines once per singer after a `B` line', () => {
    // twice the tempo from beat 8 on: every later beat lasts half as long
    const song = txt('B 8 400', 'P 1', ': 0 4 0 one', 'P 2', ': 4 4 0 two', 'P 3', ': 16 4 0 both');
    expect(beats(song)).toEqual([
      [
        [0, 4],
        [12, 0], // line break
        [12, 2],
      ],
      [
        [4, 4],
        [12, 0],
        [12, 2],
      ],
    ]);
  });

  it('counts common lines of a `#RELATIVE:YES` file from the phrase of each singer', () => {
    const song = txt(
      '#RELATIVE:YES',
      ...['P 1', ': 0 2 0 one', '- 4 8'],
      ...['P 2', ': 0 2 0 two', '- 4 10'],
      ...['P 3', ': 2 2 0 both', '- 6 20'],
      ...['P 1', ': 0 2 0 three'],
      ...['P 2', ': 0 2 0 four'],
    );
    const starts = beats(song).map((track) => track.map(([start]) => start));
    expect(starts).toEqual([
      [0, 4, 10, 14, 28],
      [0, 4, 12, 16, 30],
    ]);
  });

  it('puts a block of common lines at the end of the file where it is sung', () => {
    const song = txt(
      ...['P 1', ': 0 4 0 one', '- 6', ': 40 4 0 three'],
      ...['P 2', ': 8 4 0 two', ': 48 4 0 four'],
      ...['P 3', ': 20 4 0 both', '- 26', ': 30 4 0 again'],
    );
    expect(sung(song)).toEqual([
      'Anna: one / both / again / three',
      'Ben: two / both / again / four',
    ]);
  });

  it.each([
    ['names its third singer', ['#P3:Cleo'], []],
    ['names its third singer the old way', ['#DUETSINGERP3:Cleo'], []],
    ['has a fourth singer', [], ['P 4', ': 24 4 0 four']],
  ])('keeps a third singer when the file %s', (_, headers, more) => {
    const { tracks } = parseUltraStarTxt(
      txt(...headers, 'P 1', ': 0 4 0 one', 'P 2', ': 8 4 0 two', 'P 3', ': 16 4 0 x', ...more),
    );
    expect(tracks.slice(0, 3).map((t) => t.notes.map((n) => n.text))).toEqual([
      ['one'],
      ['two'],
      ['x'],
    ]);
  });
});
