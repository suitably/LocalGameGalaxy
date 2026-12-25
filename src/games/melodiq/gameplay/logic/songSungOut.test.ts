import { describe, expect, it } from 'vitest';
import type { Note } from '../../logic/songVocals';
import { isSongSungOut, lastScoredBeat, type SongSinger } from './songSungOut';

const note = (start: number, duration: number, type: Note['type'] = ':'): Note => ({
  type,
  start,
  duration,
  pitch: 0,
  text: 'la',
});
const NOTES = [note(0, 4), note(10, 10)];
const singer = (over: Partial<SongSinger> = {}): SongSinger => ({
  config: { deviceId: 'mic' },
  score: 100,
  notes: NOTES,
  ...over,
});
/** 100 ms per beat, the first beat at 1 s: the last note of `NOTES` ends at 3 s. */
const at = (songTimeMs: number, hostMicLatencyMs = 0) => ({
  songTimeMs,
  hostMicLatencyMs,
  gapMs: 1000,
  beatDurationMs: 100,
});

describe('lastScoredBeat', () => {
  it('ignores freestyle notes and line breaks after the last scored note', () => {
    expect(lastScoredBeat([...NOTES, note(30, 5, 'F'), note(40, 0, '-')])).toBe(20);
    expect(lastScoredBeat([note(0, 4, 'F')])).toBeNull();
    expect(lastScoredBeat([])).toBeNull();
  });
});

describe('isSongSungOut', () => {
  it('is true once the last scored note has passed', () => {
    expect(isSongSungOut([singer()], at(2000))).toBe(false);
    expect(isSongSungOut([singer()], at(3000))).toBe(false);
    expect(isSongSungOut([singer()], at(3001))).toBe(true);
  });

  it("waits for a singer's latency: the last note is still being scored", () => {
    expect(isSongSungOut([singer()], at(3100, 150))).toBe(false);
    expect(isSongSungOut([singer()], at(3151, 150))).toBe(true);
  });

  it('waits for the longest part of a duet, whoever sings it', () => {
    const duet = [singer(), singer({ notes: [note(0, 40)] })];
    expect(isSongSungOut(duet, at(4000))).toBe(false);
    expect(isSongSungOut(duet, at(5001))).toBe(true);
  });

  it('does not wait for a phone that only watches', () => {
    const watcher = singer({
      config: { deviceId: 'phone', isRemote: true, hidePitch: true },
      notes: [note(0, 400)],
    });
    expect(isSongSungOut([singer(), watcher], at(3001))).toBe(true);
    expect(isSongSungOut([watcher], at(50000))).toBe(false);
  });

  it('is false when nobody sings or nobody has a point', () => {
    expect(isSongSungOut([], at(9000))).toBe(false);
    expect(isSongSungOut([singer({ score: 0 })], at(9000))).toBe(false);
    expect(isSongSungOut([singer({ score: 0 }), singer()], at(9000))).toBe(true);
  });
});
