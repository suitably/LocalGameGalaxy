// @vitest-environment happy-dom
import { afterEach, describe, it, expect } from 'vitest';
import { cleanWindowUrlQuery, parseGameUrlParams } from './parseGameUrlParams';

describe('parseGameUrlParams', () => {
  it('extracts parameters from search query', () => {
    const params = parseGameUrlParams('?room=ABC&name=Alice', '');
    expect(params.get('room')).toBe('ABC');
    expect(params.get('name')).toBe('Alice');
  });

  it('extracts parameters from hash query', () => {
    const params = parseGameUrlParams('', '#/games/gartic?room=XYZ&test=1');
    expect(params.get('room')).toBe('XYZ');
    expect(params.get('test')).toBe('1');
  });

  it('prioritizes search over hash query when both exist', () => {
    const params = parseGameUrlParams('?room=FROM_SEARCH', '#/games/gartic?room=FROM_HASH');
    expect(params.get('room')).toBe('FROM_SEARCH');
  });

  it('handles empty or missing parameters gracefully', () => {
    const params = parseGameUrlParams('', '');
    expect(params.get('room')).toBeNull();
  });
});

describe('cleanWindowUrlQuery', () => {
  afterEach(() => window.history.replaceState({}, '', '/'));

  it.each([
    ['/games/guessart', '/games/guessart'],
    ['/games/guessart?gameId=g1&player=p1', '/games/guessart'],
    ['/games/guessart?gameId=g1#k=secret', '/games/guessart#k=secret'],
    ['/#/games/wordle?duel=x', '/#/games/wordle'],
  ])('turns %s into %s', (before, after) => {
    window.history.replaceState({}, '', before);
    cleanWindowUrlQuery();
    const { pathname, search, hash } = window.location;
    expect(pathname + search + hash).toBe(after);
  });
});
