import { describe, expect, it } from 'vitest';
import { parseGameUrlParams } from './parseGameUrlParams';

describe('parseGameUrlParams', () => {
  it('still reads the hash-route params when the page URL has its own query', () => {
    const params = parseGameUrlParams('?utm_source=share', '#/games/guessart?gameId=g1&player=p1');
    expect(params.get('gameId')).toBe('g1');
    expect(params.get('player')).toBe('p1');
  });
});
