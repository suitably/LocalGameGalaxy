import { beforeEach, describe, expect, it } from 'vitest';
import { STORAGE_PREFIXES, storage } from '../../../lib/storage';
import { keepSealedGame, keptSealedGame } from './sealedGameKeep';

const launch = (statusAt: number) =>
  storage.setJson(`${STORAGE_PREFIXES.PARTY_STATE}R`, { roomId: 'R', statusAt });

describe('keeping a sealed game across a host reload', () => {
  beforeEach(() => launch(100));

  it('gives the state back in the same game run', () => {
    keepSealedGame('R', 'c', { wins: 2 });
    expect(keptSealedGame('R', 'c')).toEqual({ wins: 2 });
  });

  it('forgets it when the game is launched again, and on other channels', () => {
    keepSealedGame('R', 'c', { wins: 2 });
    expect(keptSealedGame('R', 'other')).toBeNull();
    launch(200);
    expect(keptSealedGame('R', 'c')).toBeNull();
  });
});
