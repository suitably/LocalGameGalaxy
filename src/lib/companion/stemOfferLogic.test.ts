import { describe, expect, it } from 'vitest';
import type { StemOffer } from './libraryShareApi';
import { splitStemOffers, stemOfferName } from './stemOfferLogic';

const offer = (title: string, recording: StemOffer['recording'], bytes: number): StemOffer => ({
  id: title,
  title,
  artist: 'Band',
  recording,
  bytes,
});

describe('stem offers', () => {
  it('keeps the different recordings apart and sums only what can be added', () => {
    const split = splitStemOffers([
      offer('B', 'same', 2),
      offer('C', 'different', 100),
      offer('A', 'same', 3),
    ]);
    expect(split.same.map((o) => o.title)).toEqual(['A', 'B']);
    expect(split.different.map((o) => o.title)).toEqual(['C']);
    expect(split.sameBytes).toBe(5);
  });

  it('names a song with and without artist', () => {
    expect(stemOfferName({ artist: 'Band', title: 'Song' })).toBe('Band – Song');
    expect(stemOfferName({ artist: '', title: 'Song' })).toBe('Song');
  });
});
