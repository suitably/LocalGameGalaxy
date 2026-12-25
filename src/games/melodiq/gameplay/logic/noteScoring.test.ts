import { describe, expect, it, vi } from 'vitest';
import { liveScore, totalScore, pointsPerBeat } from './noteScoring';
import type { Note } from '../../logic/songVocals';

describe('totalScore', () => {
  it('sums all tracks and rounds once', () => {
    expect(totalScore({ 0: 100.4, 1: 200.4 })).toBe(301);
  });

  it('is 0 without scores', () => {
    expect(totalScore({})).toBe(0);
  });
});

describe('liveScore', () => {
  it('keeps the earlier part after a part switch, so live equals the final total', () => {
    const scores: Record<number, number> = { 0: 400.2, 1: 0 };
    expect(liveScore(scores)).toBe(400);
    scores[1] += 150.4;
    expect(liveScore(scores)).toBe(totalScore(scores));
    expect(liveScore(scores)).toBe(551);
  });
});

describe('pointsPerBeat', () => {
  it('is worked out once per track and golden multiplier (#1511)', () => {
    const track: Note[] = [
      { type: ':', start: 0, duration: 6, pitch: 0, text: 'la' },
      { type: '*', start: 6, duration: 2, pitch: 0, text: 'la' },
    ];
    const filter = vi.spyOn(track, 'filter');
    expect(pointsPerBeat(track, 2)).toBe(100);
    expect(pointsPerBeat(track, 2)).toBe(100);
    expect(filter).toHaveBeenCalledTimes(1);
    expect(pointsPerBeat(track, 7)).toBe(50);
    expect(pointsPerBeat([...track], 2)).toBe(100);
  });
});
