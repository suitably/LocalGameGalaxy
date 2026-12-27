import { describe, expect, it } from 'vitest';
import { videoGapOf, videoSeekTarget, videoTimeAt } from './videoGap';

describe('videoGapOf', () => {
  it('reads seconds with a dot or a comma', () => {
    expect(videoGapOf({ VIDEOGAP: '12.5' }, {})).toBe(12.5);
    expect(videoGapOf({ VIDEOGAP: ' -3,25 ' }, {})).toBe(-3.25);
  });

  it('is 0 without a usable header', () => {
    expect(videoGapOf(undefined, {})).toBe(0);
    expect(videoGapOf({}, {})).toBe(0);
    expect(videoGapOf({ VIDEOGAP: '' }, {})).toBe(0);
    expect(videoGapOf({ VIDEOGAP: 'abc' }, {})).toBe(0);
  });

  it('is 0 when audio and video come from one download', () => {
    expect(videoGapOf({ VIDEOGAP: '12.5' }, { isOneDownload: true })).toBe(0);
  });
});

describe('video position', () => {
  it('skips the intro of a video that is ahead', () => {
    expect(videoTimeAt(10, 5)).toBe(15);
    expect(videoSeekTarget(0, 5)).toBe(5);
  });

  it('waits at the start of a video that begins after the song', () => {
    expect(videoTimeAt(1, -3)).toBe(-2);
    expect(videoSeekTarget(1, -3)).toBe(0);
    expect(videoSeekTarget(4, -3)).toBe(1);
  });
});
