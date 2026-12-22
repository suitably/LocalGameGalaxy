import { beforeEach, describe, expect, it } from 'vitest';
import { STORAGE_PREFIXES, sessionStorageSafe, storage } from '../../../lib/storage';
import {
  forgetSealedGame,
  keepSealedGame,
  keptSealedGame,
  type SealedKeep,
} from './sealedGameKeep';

interface State {
  wins: number;
  secret: string;
}

const keep: SealedKeep<State> = {
  isState: (value): value is State => typeof (value as State | null)?.wins === 'number',
  forKeeping: (state) => ({ ...state, secret: '' }),
};

const room = (statusAt: number, hostId = 'me', players = ['me']) =>
  storage.setJson(`${STORAGE_PREFIXES.PARTY_STATE}R`, {
    roomId: 'R',
    statusAt,
    hostId,
    players: players.map((id) => ({ id })),
  });
const save = () =>
  keepSealedGame('R', 'c', 'me', keep, { wins: 2, secret: 'pear' }, { ben: ['m1'] });
const load = () => keptSealedGame('R', 'c', 'me', keep);
const raw = () => sessionStorageSafe.get(`${STORAGE_PREFIXES.SEALED_GAME}R`);

describe('keeping a sealed game across a host reload', () => {
  beforeEach(() => {
    forgetSealedGame('R');
    room(100);
  });

  it('gives the state and the handled moves back, as the game wants them kept', () => {
    save();
    expect(load()).toEqual({ state: { wins: 2, secret: '' }, handled: { ben: ['m1'] } });
  });

  it('ignores it after a new launch, on another channel and once another device hosts', () => {
    save();
    expect(keptSealedGame('R', 'other', 'me', keep)).toBeNull();
    room(200);
    expect(load()).toBeNull();
    room(100, 'other', ['me', 'other']);
    expect(load()).toBeNull();
  });

  it('removes it, and writes nothing, when this device is not the host or has left', () => {
    save();
    room(100, 'other', ['me', 'other']);
    save();
    expect(raw()).toBe('');
    room(100, 'me', []);
    save();
    expect(raw()).toBe('');
  });

  it('ignores another version and another shape', () => {
    save();
    const stored = JSON.parse(raw()) as Record<string, unknown>;
    for (const broken of [{ v: 0 }, { state: {} }, { handled: { ben: 'm1' } }]) {
      sessionStorageSafe.set(
        `${STORAGE_PREFIXES.SEALED_GAME}R`,
        JSON.stringify({ ...stored, ...broken }),
      );
      expect(load()).toBeNull();
    }
    sessionStorageSafe.set(`${STORAGE_PREFIXES.SEALED_GAME}R`, 'not json');
    expect(load()).toBeNull();
  });
});
