import { describe, expect, it } from 'vitest';
import { songVocals } from './songVocals';

const texts = (txt: string, track = 0) =>
  songVocals({ txtContent: txt })
    .tracks[track].notes.filter((n) => n.type !== '-')
    .map((n) => n.text);

describe('songVocals audit', () => {
  it('keeps a literal trailing hyphen of a lyric that is followed by a new word', () => {
    const t = '#BPM:120\n#GAP:0\n: 0 4 5 well- \n: 4 4 5 known\nE';
    // "well- " ends with a space: the word is complete, the hyphen is part of the text
    expect(texts(t).join('')).toContain('well-');
  });

  it('keeps a lyric-less note between two words (empty text)', () => {
    const t = '#BPM:120\n#GAP:0\n: 0 4 5 a\n: 4 4 5 ~\n: 8 4 5  b\nE';
    expect(texts(t)).toHaveLength(3);
  });

  it('round-trips a duet whose first track starts with a line break only', () => {
    const t = '#BPM:120\n#GAP:0\nP1\n- 0\nP2\n: 0 4 5 x\nE';
    const v = songVocals({ txtContent: t });
    expect(v.tracks.map((tr) => tr.notes.filter((n) => n.type !== '-').length)).toEqual([0, 1]);
  });

  it('keeps note order and beats of a song with a note starting at a negative beat', () => {
    const t = '#BPM:120\n#GAP:0\n: -4 4 5 a\n: 4 4 5 b\nE';
    const notes = songVocals({ txtContent: t }).tracks[0].notes;
    expect(notes.map((n) => n.start)).toEqual([-4, 4]);
  });

  it('round-trips pitches below C4 (negative UltraStar pitches)', () => {
    const t = '#BPM:120\n#GAP:0\n: 0 4 -5 a\nE';
    expect(songVocals({ txtContent: t }).tracks[0].notes[0].pitch).toBe(-5);
  });

  it('round-trips a zero-duration note', () => {
    const t = '#BPM:120\n#GAP:250\n: 0 0 5 a\n: 4 4 5 b\nE';
    expect(songVocals({ txtContent: t }).tracks[0].notes.map((n) => n.duration)).toEqual([0, 4]);
  });

  it('keeps BPM with decimals and comma', () => {
    const t = '#BPM:123,45\n#GAP:1500,5\n: 0 4 5 a\nE';
    const v = songVocals({ txtContent: t });
    expect(v.bpm).toBeCloseTo(123.45);
    expect(v.gap).toBeCloseTo(1500.5);
  });
});
