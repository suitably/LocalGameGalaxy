import { describe, expect, it } from 'vitest';
import { roundResult } from '../roundResult';

const player = (id: string, isImposter: boolean, isKicked = false) => ({
  id,
  name: id,
  isImposter,
  isKicked,
});

describe('result of an Imposter round on one device', () => {
  it('holds every imposter, the word, the hint and who was voted out', () => {
    expect(
      roundResult({
        players: [player('a', true), player('b', false, true), player('c', true)],
        selectedWord: 'lamp',
        selectedHint: 'light',
        winner: 'IMPOSTERS',
      }),
    ).toEqual({
      imposterIds: ['a', 'c'],
      word: 'lamp',
      hint: 'light',
      kicked: 'b',
      winner: 'IMPOSTERS',
    });
  });
});
