import { describe, expect, it } from 'vitest';
import { songTags } from './songTags';

describe('songTags', () => {
  it('splits at commas and trims', () => {
    expect(songTags('English, French')).toEqual(['English', 'French']);
    expect(songTags(' Rock ,Pop')).toEqual(['Rock', 'Pop']);
  });
  it('keeps a single value whole', () => {
    expect(songTags('Drum & Bass')).toEqual(['Drum & Bass']);
  });
  it('lists each value once and drops empty ones', () => {
    expect(songTags('English,, French, English,')).toEqual(['English', 'French']);
  });
  it('is empty without a value', () => {
    expect(songTags(undefined)).toEqual([]);
    expect(songTags(null)).toEqual([]);
    expect(songTags(' , ')).toEqual([]);
  });
});
