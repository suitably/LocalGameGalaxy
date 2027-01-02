import { describe, it, expect } from 'vitest';
import { parseMusicXml } from '../musicXml';
import { songSeconds } from '../timing';
import { BACKWARD, FORWARD, lyric, note, parse, score, sound, WHOLE } from './barScore';
import { parseXml } from './fixtures';

describe('tempo after repeats and jumps (#2606)', () => {
  const tempo = (bpm: number) => sound(`tempo="${bpm}"`);
  const ending = (n: number) =>
    `<barline location="left"><ending number="${n}" type="start"/></barline>`;
  const endingStop = (n: number, repeat = '') =>
    `<barline location="right"><ending number="${n}" type="stop"/>${repeat}</barline>`;
  const REPEAT = '<repeat direction="backward"/>';

  it('repeats a section at its own tempo after a slow last bar', () => {
    const song = parse([
      tempo(120) + WHOLE,
      FORWARD + WHOLE,
      WHOLE,
      tempo(60) + WHOLE + BACKWARD,
      WHOLE,
    ]);
    expect(song.measureNumbers).toEqual([1, 2, 3, 4, 2, 3, 4, 5]);
    expect(song.tempoMap).toEqual([
      { beat: 0, bpm: 120 },
      { beat: 12, bpm: 60 },
      { beat: 16, bpm: 120 },
      { beat: 24, bpm: 60 },
    ]);
    expect(songSeconds(song)).toBe(22);
  });

  it('keeps a rit. in the first ending out of the second pass and the second ending', () => {
    const song = parse([
      tempo(120) + WHOLE,
      FORWARD + WHOLE,
      ending(1) + tempo(60) + WHOLE + endingStop(1, REPEAT),
      ending(2) + WHOLE + endingStop(2),
      WHOLE,
    ]);
    expect(song.measureNumbers).toEqual([1, 2, 3, 2, 4, 5]);
    expect(song.tempoMap).toEqual([
      { beat: 0, bpm: 120 },
      { beat: 8, bpm: 60 },
      { beat: 12, bpm: 120 },
    ]);
  });

  it('sings the third verse and the third ending in the third pass (#2683)', () => {
    const verses = [1, 2, 3].map((n) => lyric(n, `v${n}`)).join('');
    const song = parse([
      FORWARD + note('C', 4, verses),
      ending(1) + note('D', 4, lyric(1, 'one')) + endingStop(1, REPEAT),
      ending(2) + note('E', 4, lyric(2, 'two')) + endingStop(2, REPEAT),
      ending(3) + note('F', 4, lyric(3, 'three')) + endingStop(3),
      WHOLE,
    ]);
    expect(song.measureNumbers).toEqual([1, 2, 1, 3, 1, 4, 5]);
    expect(song.parts[0].notes.map((n) => n.syl)).toEqual([
      'v1',
      'one',
      'v2',
      'two',
      'v3',
      'three',
      undefined,
    ]);
  });

  it('goes back to the first tempo at a D.C. al Fine, with the mark after a pickup bar', () => {
    const song = parse([
      WHOLE,
      tempo(120) + WHOLE + sound('fine="yes"'),
      tempo(90) + WHOLE,
      tempo(60) + WHOLE + sound('dacapo="yes"'),
    ]);
    expect(song.measureNumbers).toEqual([1, 2, 3, 4, 1, 2]);
    expect(song.tempoMap).toEqual([
      { beat: 0, bpm: 120 },
      { beat: 8, bpm: 90 },
      { beat: 12, bpm: 60 },
      { beat: 16, bpm: 120 },
    ]);
  });

  it('plays a D.S. and the coda at the tempo of the segno', () => {
    const song = parse([
      tempo(100) + WHOLE,
      sound('segno="s"') + WHOLE,
      WHOLE + sound('tocoda="c"'),
      tempo(60) + WHOLE + sound('dalsegno="s"'),
      sound('coda="c"') + WHOLE,
    ]);
    expect(song.measureNumbers).toEqual([1, 2, 3, 4, 2, 3, 5]);
    expect(song.tempoMap).toEqual([
      { beat: 0, bpm: 100 },
      { beat: 12, bpm: 60 },
      { beat: 16, bpm: 100 },
    ]);
  });

  it('uses the first mark for the bars before it, also when they come again', () => {
    const song = parse([FORWARD + WHOLE, tempo(90) + WHOLE, tempo(60) + WHOLE + BACKWARD]);
    expect(song.tempoMap).toEqual([
      { beat: 0, bpm: 90 },
      { beat: 8, bpm: 60 },
      { beat: 12, bpm: 90 },
      { beat: 20, bpm: 60 },
    ]);
  });
});

describe('tempo marks inside a bar (#2684)', () => {
  const tempo = (bpm: number, offset = '') =>
    `<direction><direction-type><words>t</words></direction-type>${offset}<sound tempo="${bpm}"/></direction>`;
  const HALF = note('C', 2);
  const backup = (d: number) => `<backup><duration>${d}</duration></backup>`;

  it('reads every mark of a bar at its place', () => {
    const song = parse([tempo(120) + HALF + tempo(60) + HALF, WHOLE, WHOLE]);
    expect(song.tempoMap).toEqual([
      { beat: 0, bpm: 120 },
      { beat: 2, bpm: 60 },
    ]);
    expect(songSeconds(song)).toBe(11);
  });

  it('starts a mark in the middle of a later bar there, not at the bar line', () => {
    const song = parse([tempo(120) + WHOLE, HALF + tempo(60) + HALF, WHOLE]);
    expect(song.tempoMap).toEqual([
      { beat: 0, bpm: 120 },
      { beat: 6, bpm: 60 },
    ]);
  });

  it('plays the marks of a repeated bar again', () => {
    const song = parse([FORWARD + tempo(120) + HALF + tempo(60) + HALF + BACKWARD, WHOLE]);
    expect(song.measureNumbers).toEqual([1, 1, 2]);
    expect(song.tempoMap).toEqual([
      { beat: 0, bpm: 120 },
      { beat: 2, bpm: 60 },
      { beat: 4, bpm: 120 },
      { beat: 6, bpm: 60 },
    ]);
  });

  it('follows <backup>, <forward> and chords, also when the later mark is written first', () => {
    const chordNote = note('E', 2).replace('<note>', '<note><chord/>');
    const song = parse([
      HALF +
        chordNote +
        tempo(60) +
        HALF +
        backup(4) +
        tempo(120) +
        '<forward><duration>1</duration></forward>' +
        tempo(90) +
        note('D', 3),
    ]);
    expect(song.tempoMap).toEqual([
      { beat: 0, bpm: 120 },
      { beat: 1, bpm: 90 },
      { beat: 2, bpm: 60 },
    ]);
  });

  it('adds the offset of the direction or the sound, except one for the eye only', () => {
    const bpmStart = (mark: string) =>
      parse([tempo(120) + WHOLE, mark + WHOLE]).tempoMap.map((e) => e.beat)[1];
    expect(bpmStart(tempo(60, '<offset>3</offset>'))).toBe(7);
    expect(bpmStart(tempo(60, '<offset sound="yes">3</offset>'))).toBe(7);
    expect(bpmStart(tempo(60, '<offset sound="no">3</offset>'))).toBe(4);
    expect(bpmStart('<sound tempo="60"><offset>1</offset></sound>')).toBe(5);
    // never outside the bar
    expect(bpmStart(tempo(60, '<offset>-1</offset>'))).toBe(4);
    expect(bpmStart(tempo(60, '<offset>9</offset>'))).toBe(8);
  });

  it('takes the marks of a bar from the first part that has some, in its own divisions', () => {
    const part = (id: string, divisions: number, bars: string[]) =>
      score(bars, divisions)
        .replace(/^.*(<part id="P1">.*<\/part>).*$/s, '$1')
        .replace('"P1"', `"${id}"`);
    const second = part('P2', 2, [
      tempo(120) + note('E', 4) + tempo(60) + note('E', 4),
      note('E', 2) + tempo(80) + note('E', 6),
    ]);
    const first = score([WHOLE, HALF + tempo(90) + HALF]);
    const xml = first.replace('</score-partwise>', `${second}</score-partwise>`);
    expect(parseMusicXml(xml, 'parts.musicxml', parseXml).tempoMap).toEqual([
      { beat: 0, bpm: 120 },
      { beat: 2, bpm: 60 },
      { beat: 6, bpm: 90 },
    ]);
  });

  it('uses the written metronome mark when the score has no <sound tempo>', () => {
    const metronome =
      '<direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>72</per-minute></metronome></direction-type></direction>';
    expect(parse([metronome + WHOLE, WHOLE]).tempoMap).toEqual([{ beat: 0, bpm: 72 }]);
  });
});
