import { describe, expect, it } from 'vitest';
import { collectCustomDecks, customTableImage, sanitizeTtsUrl } from './ttsUrl';
import type { TTSCustomDeckEntry, TTSObjectState, TTSSaveFile } from '../ttsTypes';

describe('sanitizeTtsUrl', () => {
  it('returns empty for missing or blank input', () => {
    expect(sanitizeTtsUrl(undefined)).toBe('');
    expect(sanitizeTtsUrl('   ')).toBe('');
  });
  it('rewrites legacy Steam cloud hosts to the CDN', () => {
    expect(sanitizeTtsUrl('http://cloud-3.steamusercontent.com/ugc/1/ABC/')).toBe(
      'https://steamusercontent-a.akamaihd.net/ugc/1/ABC/',
    );
    expect(sanitizeTtsUrl('https://CLOUD-12.steamusercontent.com/x')).toBe(
      'https://steamusercontent-a.akamaihd.net/x',
    );
  });
  it('upgrades http to https for any host and trims', () => {
    expect(sanitizeTtsUrl('  http://i.imgur.com/a.png ')).toBe('https://i.imgur.com/a.png');
    expect(sanitizeTtsUrl('https://example.com/a.png')).toBe('https://example.com/a.png');
  });
});

describe('customTableImage', () => {
  it('only returns an image for custom tables', () => {
    const save = (o: Record<string, unknown>) => o as unknown as TTSSaveFile;
    expect(customTableImage(save({ Table: 'Table_Custom', TableURL: 'http://a/b.png' }))).toBe(
      'https://a/b.png',
    );
    expect(
      customTableImage(save({ Table: 'Table_Felt', TableURL: 'http://a/b.png' })),
    ).toBeUndefined();
    expect(customTableImage(save({ Table: 'Table_Custom' }))).toBeUndefined();
  });
});

describe('collectCustomDecks', () => {
  const deck = (n: string) =>
    ({ FaceURL: `http://f/${n}`, BackURL: `http://b/${n}` }) as unknown as TTSCustomDeckEntry;
  it('collects nested decks, sanitizes URLs and keeps the first entry per key', () => {
    const objs = [
      {
        CustomDeck: { '1': deck('one') },
        ContainedObjects: [{ CustomDeck: { '2': deck('two'), '1': deck('dup') } }],
      },
    ] as unknown as TTSObjectState[];
    const out: Record<string, TTSCustomDeckEntry> = {};
    collectCustomDecks(objs, out);
    expect(Object.keys(out).sort()).toEqual(['1', '2']);
    expect(out['1'].FaceURL).toBe('https://f/one');
    expect(out['2'].BackURL).toBe('https://b/two');
  });
});
