import { describe, expect, it } from 'vitest';
import { parseUltraStarTxt } from '../ultrastar';

describe('parseUltraStarTxt audit', () => {
  it('keeps the first header when the file starts with a UTF-8 BOM', () => {
    const song = parseUltraStarTxt('\uFEFF#BPM:200\n#GAP:500\n: 0 4 0 la\nE');
    expect(song.bpm).toBe(200);
    expect(song.headers.BPM).toBe('200');
  });

  it('keeps a note whose lyric is empty and has no trailing space', () => {
    const song = parseUltraStarTxt('#BPM:120\n: 0 4 5\n: 4 4 7 la\nE');
    expect(song.tracks[0].notes).toHaveLength(2);
  });

  it('keeps notes of a `P 2` track when the line has trailing/double spaces', () => {
    const song = parseUltraStarTxt('P  2\n: 0 4 5 la\nE');
    expect(song.tracks[1]?.notes).toHaveLength(1);
  });
});
