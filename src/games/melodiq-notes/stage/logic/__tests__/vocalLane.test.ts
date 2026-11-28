import { describe, expect, it } from 'vitest';
import type { AudioMap, ScorePart, ScoreSong } from '../../../../../modules/music-score';
import {
  laneFromScore,
  laneFromTxt,
  linesAt,
  lyricLines,
  readTxtLyrics,
  scoreVocalPart,
  syllableText,
  type LaneNote,
} from '../vocalLane';

const note = (t: number, syl: string, dur = 1, pitch = 60): LaneNote => ({ t, dur, pitch, syl });

const part = (over: Partial<ScorePart>): ScorePart => ({
  id: 'P1',
  name: 'Voice',
  notes: [],
  isDrum: false,
  program: null,
  guess: 'vocals',
  ...over,
});

const TXT = [
  '#TITLE:Song',
  '#ARTIST:Band',
  '#BPM:120',
  '#GAP:1000',
  ': 0 4 0 Hel',
  ': 4 4 2 lo ',
  '- 10',
  ': 12 4 4 world',
  'E',
].join('\n');

describe('lyricLines', () => {
  it('splits at the given breaks', () => {
    const lines = lyricLines([note(0, 'a'), note(1, 'b'), note(4, 'c')], [2.5]);
    expect(lines.map((l) => l.notes.map((n) => n.syl))).toEqual([['a', 'b'], ['c']]);
    expect(lines[0]).toMatchObject({ start: 0, end: 2 });
  });

  it('without breaks splits at long rests', () => {
    const lines = lyricLines([note(0, 'a'), note(1, 'b'), note(5, 'c')]);
    expect(lines).toHaveLength(2);
  });

  it('without breaks splits after a few words, never inside a word', () => {
    const words = lyricLines(Array.from({ length: 10 }, (_, i) => note(i, `w${i}`)));
    expect(words.map((l) => l.notes.length)).toEqual([8, 2]);
    expect(lyricLines([...Array(8)].map((_, i) => note(i, `x${i}-`)))).toHaveLength(1);
  });
});

describe('linesAt', () => {
  const lines = lyricLines([note(0, 'a'), note(4, 'b'), note(8, 'c')], [2, 6]);
  it('gives the line being sung or coming next, and the one after', () => {
    expect(linesAt(lines, 0.5).current?.start).toBe(0);
    expect(linesAt(lines, 2).current?.start).toBe(4);
    expect(linesAt(lines, 2).next?.start).toBe(8);
    expect(linesAt(lines, 20)).toEqual({ current: null, next: null });
  });
});

describe('scoreVocalPart / laneFromScore', () => {
  it('takes the first vocal part with lyrics', () => {
    const song = {
      parts: [
        part({ id: 'G', guess: 'guitar', notes: [{ t: 0, dur: 1, pitch: 50, syl: 'x' }] }),
        part({ id: 'V0', notes: [{ t: 0, dur: 1, pitch: 60 }] }),
        part({ id: 'V1', notes: [{ t: 0, dur: 1, pitch: 62, syl: 'la' }] }),
      ],
    } as ScoreSong;
    expect(scoreVocalPart(song)?.id).toBe('V1');
    const lane = laneFromScore(scoreVocalPart(song)!);
    expect(lane).toMatchObject({ lo: 60, hi: 64 });
    expect(lane?.lines).toHaveLength(1);
  });

  it('gives no lane for a part without syllables', () => {
    expect(laneFromScore(part({ notes: [{ t: 0, dur: 1, pitch: 60 }] }))).toBeNull();
  });
});

describe('readTxtLyrics / laneFromTxt', () => {
  it('reads the sung track and maps it to mix seconds', () => {
    const txt = readTxtLyrics(TXT)!;
    expect(txt.part.notes.map((n) => n.syl)).toEqual(['Hel-', 'lo', 'world']);
    // GAP 1 s; UltraStar beats are quarter beats at 120 BPM
    expect(txt.map.secAt(txt.part.notes[0].t)).toBeCloseTo(1);
  });

  it('is null for a txt without sung notes or garbage', () => {
    expect(readTxtLyrics('#TITLE:x\nE')).toBeNull();
    expect(readTxtLyrics('')).toBeNull();
  });

  it('moves the notes onto the stage beats through the shared mix', () => {
    const txt = readTxtLyrics(TXT)!;
    // stage: 60 BPM, bar 1 at 1 s in the recording → one stage beat per second, beat 0 = 1 s
    const stage: AudioMap = { secAt: (b) => b + 1, beatAt: (s) => s - 1 };
    const lane = laneFromTxt(txt, stage)!;
    expect(lane.notes[0].t).toBeCloseTo(0);
    const secPerTxtBeat = (b: number) => txt.map.secAt(b) - 1;
    expect(lane.notes[2].t).toBeCloseTo(secPerTxtBeat(txt.part.notes[2].t));
    expect(lane.lines.map((l) => l.notes.length)).toEqual([2, 1]);
  });
});

describe('syllableText', () => {
  it('joins word parts and spaces finished words', () => {
    expect(syllableText('Hel-') + syllableText('lo')).toBe('Hello ');
  });
});
