import { describe, expect, it } from 'vitest';
import type { LyricsOffer } from './libraryShareApi';
import { aiSyncedOnly, changedText, lyricsRequest } from './lyricsOfferLogic';

const offer = (id: string, theirs: string | null, ours: string | null): LyricsOffer => ({
  id,
  title: id,
  artist: '',
  theirs: { changedAt: 1, aiSync: theirs },
  ours: { changedAt: 1, aiSync: ours },
});

describe('lyrics offers', () => {
  it('the action for all takes only what is AI-synced there and not here', () => {
    const offers = [
      offer('a', 'PC', null),
      offer('b', 'PC', 'Phone'),
      offer('c', null, null),
      offer('d', null, 'Phone'),
    ];
    expect(aiSyncedOnly(offers).map((o) => o.id)).toEqual(['a']);
  });

  it('asks for the lyrics only', () => {
    expect(lyricsRequest({ id: 'a' })).toEqual({ kind: 'song', id: 'a', lyrics: true });
  });

  it('shows a dash without a date', () => {
    expect(changedText(0, 'en')).toBe('–');
    expect(changedText(Date.UTC(2027, 0, 1, 12), 'en')).toContain('2027');
  });
});
