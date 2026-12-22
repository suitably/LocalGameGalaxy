import { describe, expect, it } from 'vitest';
import { handOverHost } from './hostHandover';
import {
  adoptState,
  compareOwnStates,
  isRoomState,
  nextUpdate,
  withoutFutureTimes,
} from './partyStates';
import { takeOverHost } from './partySession';
import type { PartyPlayer, PartyRoomState } from './universalPartyManager';

const player = (id: string, extra: Partial<PartyPlayer> = {}): PartyPlayer => ({
  id,
  name: id,
  avatarColor: '#000',
  isHost: id === 'host',
  score: 0,
  joinedAt: 1,
  slot: 0,
  ...extra,
});
const room = (extra: Partial<PartyRoomState> = {}): PartyRoomState => ({
  roomId: 'R',
  hostId: 'host',
  hostEpoch: 5,
  status: 'lobby',
  statusAt: 10,
  activeGame: null,
  players: [player('host'), player('me', { slot: 1 }), player('ben', { slot: 2 })],
  updatedAt: 10,
  ...extra,
});

describe('isRoomState', () => {
  it('accepts what a host sends, also without the optional fields', () => {
    expect(isRoomState(room())).toBe(true);
    expect(isRoomState(room({ left: { ben: 3 }, stammtisch: 'Friday' }))).toBe(true);
  });

  it('refuses fields that would break whoever reads them', () => {
    const wrong = [
      { hostId: 1 },
      { updatedAt: '1' },
      { stammtisch: {} },
      { left: null },
      { players: {} },
      { players: [null] },
    ];
    for (const extra of wrong)
      expect(isRoomState({ ...room(), ...extra } as unknown as PartyRoomState)).toBe(false);
  });
});

describe('adoptState', () => {
  it('replaces what the device knew, however new that looks', () => {
    const known = room({
      status: 'in_game',
      statusAt: 9_999,
      left: { cleo: 9_999 },
      players: [player('host'), player('ben', { name: 'Rude', updatedAt: 9_999 })],
    });
    expect(adoptState(known, room(), 'me')).toEqual(room());
    expect(adoptState(null, room(), 'me')).toEqual(room());
  });

  it('keeps the own change until the host has it, but not the own seat and score', () => {
    const mine = player('me', { name: 'New', updatedAt: 20, slot: 0, score: 7 });
    const known = room({ players: [player('host'), mine] });
    const me = (incoming: PartyRoomState) =>
      adoptState(known, incoming, 'me').players.find((p) => p.id === 'me');
    expect(me(room())).toMatchObject({ name: 'New', slot: 1, score: 0 });
    expect(me(room({ players: [player('host')] }))).toMatchObject({ name: 'New', slot: undefined });
    const heard = player('me', { name: 'New (2)', updatedAt: 20, slot: 1, score: 3 });
    expect(me(room({ players: [heard] }))).toEqual(heard);
  });

  it('takes from the host whether this device could host, like every other device', () => {
    // Joined again under the same name: the host sees no change and keeps its older entry.
    const known = room({ players: [player('host'), player('me', { updatedAt: 20 })] });
    const listed = room({ players: [player('host'), player('me', { hostJoin: 'join-data' })] });
    const me = adoptState(known, listed, 'me').players.find((p) => p.id === 'me');
    expect(me).toMatchObject({ updatedAt: 20, hostJoin: 'join-data' });
  });

  it('believes the host that removed this player', () => {
    const removed = room({ players: [player('host')], left: { me: 30 } });
    const known = room({ players: [player('host'), player('me', { updatedAt: 20 })] });
    expect(adoptState(known, removed, 'me').players.map((p) => p.id)).toEqual(['host']);
  });

  it('marks the host the state names', () => {
    const { players } = adoptState(null, room({ hostId: 'ben' }), 'me');
    expect(players.filter((p) => p.isHost).map((p) => p.id)).toEqual(['ben']);
  });
});

describe('a device that becomes host', () => {
  it('cuts times to come, and keeps the others', () => {
    const state = room({
      statusAt: 500,
      updatedAt: 500,
      left: { cleo: 500, dora: 20 },
      players: [player('host', { joinedAt: 500, updatedAt: 500 }), player('me')],
    });
    expect(withoutFutureTimes(state, 100)).toEqual({
      ...state,
      statusAt: 100,
      updatedAt: 100,
      left: { cleo: 100, dora: 20 },
      players: [player('host', { joinedAt: 100, updatedAt: 100 }), player('me')],
    });
    const plain = room({ statusAt: undefined });
    expect(withoutFutureTimes(plain, 100)).toEqual(plain);
  });

  it('names whom it replaced; after a handover nobody was replaced', () => {
    const taken = takeOverHost(room(), 'ben', 100);
    expect(taken).toMatchObject({
      hostId: 'ben',
      hostEpoch: 6,
      replaces: { id: 'host', epoch: 5 },
    });
    expect(handOverHost(taken, 'ben', 'me', 200)?.replaces).toBeUndefined();
  });
});

describe('two pages of the host', () => {
  it('order their states by epoch, then by time, which never goes back', () => {
    const state = room();
    expect(compareOwnStates(room({ hostEpoch: 6, updatedAt: 1 }), state)).toBeGreaterThan(0);
    expect(compareOwnStates(state, room({ updatedAt: 11 }))).toBeLessThan(0);
    expect(compareOwnStates(state, room())).toBe(0);
    const twin = room({ gameId: 'x' });
    expect(compareOwnStates(state, twin)).toBe(-compareOwnStates(twin, state));
    expect(compareOwnStates(state, twin)).not.toBe(0);
    expect([nextUpdate(state, 500), nextUpdate(state, 3)]).toEqual([500, 11]);
  });
});
