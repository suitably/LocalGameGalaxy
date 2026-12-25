import { describe, expect, it } from 'vitest';
import type { Note } from '../../logic/songVocals';
import { TRACK_MAX_POINTS } from './noteScoring';
import {
  addNotePoints,
  isRewind,
  type NoteScores,
  rewindNoteScores,
  rewindSegments,
  trackScore,
} from './rewindScore';

const note = (start: number): Note => ({ type: ':', start, duration: 4, pitch: 60, text: 'la' });

describe('isRewind', () => {
  it('is a real step back, not jitter, a pause or a step forward', () => {
    expect(isRewind(30, 20)).toBe(true);
    expect(isRewind(4, 0)).toBe(true);
    expect(isRewind(30, 29.6)).toBe(false);
    expect(isRewind(30, 30)).toBe(false);
    expect(isRewind(30, 40)).toBe(false);
  });
});

describe('addNotePoints', () => {
  it('stops at the tick that reaches the worth of the note', () => {
    const scores: NoteScores = {};
    const hit = { trackIndex: 0, noteIndex: 2, points: 30, noteWorth: 100 };
    for (let i = 0; i < 10; i++) addNotePoints(scores, hit);
    expect(scores).toEqual({ 0: { 2: 120 } });
  });
});

describe('trackScore', () => {
  it('sums the notes of one track and stays within the maximum', () => {
    expect(trackScore({ 0: { 0: 100, 3: 50 }, 1: { 0: 7 } }, 0)).toBe(150);
    expect(trackScore({ 0: { 0: 600, 1: 401 } }, 0)).toBe(TRACK_MAX_POINTS);
    expect(trackScore({}, 1)).toBe(0);
  });
});

describe('rewindNoteScores', () => {
  const tracks = [
    [note(0), note(4), note(8)],
    [note(2), note(6)],
  ];
  const scores: NoteScores = { 0: { 0: 10, 1: 20, 2: 30 }, 1: { 0: 40, 1: 50 } };

  it('keeps the notes that started before the new position, on every track', () => {
    expect(rewindNoteScores(scores, (t) => tracks[t], 5)).toEqual({
      0: { 0: 10, 1: 20 },
      1: { 0: 40 },
    });
  });

  it('keeps nothing before the first note', () => {
    expect(rewindNoteScores(scores, (t) => tracks[t], -3)).toEqual({ 0: {}, 1: {} });
  });
});

describe('rewindSegments', () => {
  it('drops later segments and cuts the one that spans the position', () => {
    const seg = (noteIndex: number, startBeat: number, endBeat: number) => ({
      noteIndex,
      startBeat,
      endBeat,
    });
    const segments = { 0: [seg(0, 0, 3)], 1: [seg(1, 4, 5), seg(1, 5.5, 8)], 2: [seg(2, 8, 12)] };
    expect(rewindSegments(segments, 6)).toEqual({
      0: [seg(0, 0, 3)],
      1: [seg(1, 4, 5), seg(1, 5.5, 6)],
    });
    expect(segments[1][1].endBeat).toBe(8);
  });
});
