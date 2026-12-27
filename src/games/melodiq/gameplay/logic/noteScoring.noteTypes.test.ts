import { describe, expect, it } from 'vitest';
import { activeNoteIndex, isScoredNote, pointsPerBeat } from './noteScoring';
import { matchPitch } from './pitchMatch';
import type { Note } from '../../logic/songVocals';

const n = (type: string, start: number, duration: number, pitch: number): Note => ({
  type,
  start,
  duration,
  pitch,
  text: 'x',
});

describe('melodiq scoring audit', () => {
  it('freestyle notes (F) are not scored', () => {
    expect(isScoredNote(n('F', 0, 4, 5))).toBe(false);
    const notes = [n(':', 0, 4, 5), n('F', 4, 4, 5)];
    expect(pointsPerBeat(notes, 2)).toBeCloseTo(1000 / 4);
  });

  it('a freestyle note gives no points even when the pitch matches', () => {
    const r = matchPitch({
      notes: [n('F', 0, 4, 5)],
      beat: 1,
      sungNote: 5,
      deltaTimeMs: 16,
      beatDurationMs: 125,
      goldenNoteMultiplier: 2,
      scoreWeight: 1,
    });
    expect(r.kind).not.toBe('hit');
  });

  it('rap notes score for a voice at any pitch, golden rap double', () => {
    const notes = [n('R', 0, 4, 0), n('G', 4, 4, 0)];
    const sing = (beat: number) =>
      matchPitch({
        notes,
        beat,
        sungNote: 66,
        deltaTimeMs: 125,
        beatDurationMs: 125,
        goldenNoteMultiplier: 2,
        scoreWeight: 1,
      });
    const rap = sing(1);
    const golden = sing(5);
    expect(rap).toMatchObject({ kind: 'hit', noteIndex: 0 });
    expect(golden).toMatchObject({ kind: 'hit', noteIndex: 1 });
    // 4 beats + 4 golden rap beats counted twice; a golden hit is worth twice the multiplier'd beat
    expect(pointsPerBeat(notes, 2)).toBeCloseTo(1000 / 12);
    if (rap.kind === 'hit' && golden.kind === 'hit') {
      expect(golden.points).toBeCloseTo(rap.points * 2);
    }
  });

  it('at the shared boundary of two adjacent notes the later note is active', () => {
    const notes = [n(':', 0, 4, 5), n(':', 4, 4, 9)];
    expect(activeNoteIndex(notes, 4)).toBe(1);
  });
});
