import { describe, expect, it } from 'vitest';
import { customCardIndex } from './customCardIndex';

describe('customCardIndex (#2255)', () => {
  it.each([
    ['7', ['7']],
    ['+2', ['+2']],
    [' Skip ', ['Ski']],
    ['Draw 2', ['Dra', '2']],
    ['Draw 4', ['Dra', '4']],
    ['Wild Draw Four', ['Wil', 'Fou']],
    ['100', ['100']],
    ['1000', ['10…']],
    ['👨‍👩‍👧‍👦👍🏽🃏⭐', ['👨‍👩‍👧‍👦👍🏽🃏']],
  ])('%j shows %j', (text, lines) => {
    expect(customCardIndex(text)).toEqual(lines);
  });

  it.each(['', '  ', 'Go to jail and do not pass the start'])('%j has no index', (text) => {
    expect(customCardIndex(text)).toEqual([]);
  });
});
