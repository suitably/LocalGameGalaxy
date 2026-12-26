import { describe, expect, it } from 'vitest';
import { carriesCompanionKey, withoutCompanionKeys } from './phoneSafeData';

describe('carriesCompanionKey', () => {
  it.each([
    '/media?path=a.jpg&token=t',
    '/media?token=t&path=a.jpg',
    'http://localhost:3000/media?path=a.jpg&token=t&v=2',
    'HTTPS://server/media?token=t',
  ])('is true for %s', (url) => expect(carriesCompanionKey(url)).toBe(true));

  it.each([
    'https://www.youtube.com/watch?v=abc',
    'https://example.com/cover.jpg',
    '/media?path=token=.jpg',
    'data:image/jpeg;base64,AAAA',
    'What is a ?token=',
    undefined,
    7,
  ])('is false for %s', (value) => expect(carriesCompanionKey(value)).toBe(false));
});

describe('withoutCompanionKeys', () => {
  it('drops the URLs at any depth and keeps the rest', () => {
    const url = '/media?path=a&token=t';
    const data = { id: 's', cover: url, bpm: 120, none: null, scores: [{ file: 'a', url }, url] };
    expect(withoutCompanionKeys([data])).toEqual([
      { id: 's', bpm: 120, none: null, scores: [{ file: 'a' }] },
    ]);
    expect(data.cover).toBe(url);
  });

  it('leaves files as they are', () => {
    const cover = new Blob(['x']);
    expect(withoutCompanionKeys({ cover }).cover).toBe(cover);
  });
});
