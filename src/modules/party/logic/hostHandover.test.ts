import { describe, expect, it } from 'vitest';
import { handOverHost, hostChangeFor, lostHostNotice, standbyHosts } from './hostHandover';
import { isHostJoin } from './hostJoin';
import { addPresencePlayer, mergeIncomingState } from './partyRoster';
import { shouldTakeOverHost, takeOverHost } from './partySession';
import type { PartyPlayer, PartyRoomState } from './universalPartyManager';

const WD = '192.168.1.20:47800:AbC-_0123456789';
const player = (id: string, extra: Partial<PartyPlayer> = {}): PartyPlayer => ({
  id,
  name: id,
  avatarColor: '#000',
  isHost: false,
  score: 0,
  joinedAt: 1,
  ...extra,
});
const room = (players: PartyPlayer[], hostId = 'host'): PartyRoomState => ({
  roomId: 'ROOM',
  hostId,
  hostEpoch: 2,
  status: 'lobby',
  activeGame: null,
  players: players.map((p) => ({ ...p, isHost: p.id === hostId })),
  updatedAt: 1,
});

describe('isHostJoin', () => {
  it('accepts address, port and hash; rejects anything that is not such a value', () => {
    expect(isHostJoin(WD)).toBe(true);
    expect(isHostJoin('[fe80::1],192.168.1.20:47800:hash_-')).toBe(true);
    expect(isHostJoin('short')).toBe(false);
    expect(isHostJoin('has space:47800:hash')).toBe(false);
    expect(isHostJoin(`${WD}\n`)).toBe(false);
    expect(isHostJoin('x'.repeat(401))).toBe(false);
    expect(isHostJoin(undefined)).toBe(false);
  });
});

describe('standby hosts and handover', () => {
  const state = room([
    player('host', { hostJoin: WD }),
    player('anna'),
    player('ben', { hostJoin: WD }),
  ]);

  it('lists players that announce a listener, without the host', () => {
    expect(standbyHosts(state).map((p) => p.id)).toEqual(['ben']);
  });

  it('hands the room over with a higher epoch and marks the new host', () => {
    const next = handOverHost(state, 'host', 'ben', 50)!;
    expect(next.hostId).toBe('ben');
    expect(next.hostEpoch).toBe(3);
    expect(next.updatedAt).toBe(50);
    expect(next.players.filter((p) => p.isHost).map((p) => p.id)).toEqual(['ben']);
  });

  it('refuses a handover by a non-host, to oneself or to someone outside the room', () => {
    expect(handOverHost(state, 'anna', 'ben', 50)).toBeNull();
    expect(handOverHost(state, 'host', 'host', 50)).toBeNull();
    expect(handOverHost(state, 'host', 'nobody', 50)).toBeNull();
  });
});

describe('hostChangeFor', () => {
  const after = room([player('host'), player('anna'), player('ben', { hostJoin: WD })], 'ben');

  it('is none while the host stays, and before any host is known', () => {
    expect(hostChangeFor('ben', after, 'anna')).toEqual({ kind: 'none' });
    expect(hostChangeFor(null, { hostId: '', players: [] }, 'anna')).toEqual({ kind: 'none' });
  });

  it('tells the new host, the old host and a guest what to do', () => {
    expect(hostChangeFor('host', after, 'ben')).toEqual({ kind: 'became-host' });
    expect(hostChangeFor('host', after, 'host')).toEqual({
      kind: 'relink',
      join: WD,
      stoppedHosting: true,
    });
    expect(hostChangeFor('host', after, 'anna')).toEqual({
      kind: 'relink',
      join: WD,
      stoppedHosting: false,
    });
    // First state after joining: the host is new to this device too.
    expect(hostChangeFor(null, after, 'anna').kind).toBe('relink');
  });

  it('reports a new host without a listener', () => {
    const browserHost = room([player('host'), player('anna')], 'anna');
    expect(hostChangeFor('host', browserHost, 'host')).toEqual({
      kind: 'no-direct-host',
      stoppedHosting: true,
    });
  });
});

describe('standby host in presence and takeover', () => {
  it('takes a changed hostJoin from a ping even without a rename, and drops a bad one', () => {
    const state = room([player('host'), player('ben', { updatedAt: 10 })]);
    const announced = addPresencePlayer(state, player('ben', { updatedAt: 10, hostJoin: WD }), 20)!;
    expect(announced.players.find((p) => p.id === 'ben')?.hostJoin).toBe(WD);
    expect(
      addPresencePlayer(announced, player('ben', { updatedAt: 10, hostJoin: WD }), 30),
    ).toBeNull();

    const withdrawn = addPresencePlayer(announced, player('ben', { updatedAt: 10 }), 40)!;
    expect(withdrawn.players.find((p) => p.id === 'ben')?.hostJoin).toBeUndefined();
    expect(
      addPresencePlayer(state, player('ben', { updatedAt: 10, hostJoin: 'bad value' }), 50),
    ).toBeNull();
  });

  it('prefers a standby host over a lower seat when the host is gone, on a room listener', () => {
    const state = room([
      player('host', { slot: 0, hostJoin: WD }),
      player('anna', { slot: 1 }),
      player('ben', { slot: 2, hostJoin: WD }),
    ]);
    // The host was last heard at 0, the others keep pinging.
    const seenAt = (id: string) => (id === 'host' ? 0 : 100_000);
    expect(shouldTakeOverHost(state, 'ben', seenAt, 100_000)).toBe(true);
    expect(shouldTakeOverHost(state, 'anna', seenAt, 100_000)).toBe(false);

    const noStandby = room([
      player('host', { slot: 0 }),
      player('anna', { slot: 1 }),
      player('ben', { slot: 2 }),
    ]);
    expect(shouldTakeOverHost(noStandby, 'anna', seenAt, 100_000)).toBe(true);
    // Without one, saying that it has a listener puts nobody first (ADR-0017).
    const boasting = room([...noStandby.players.slice(0, 2), state.players[2]]);
    expect(shouldTakeOverHost(boasting, 'anna', seenAt, 100_000)).toBe(true);
  });
});

describe('lostHostNotice', () => {
  const running: PartyRoomState = {
    ...room([player('host'), player('ben', { hostJoin: WD })]),
    status: 'in_game',
    statusAt: 5,
    activeGame: 'werewolf',
  };
  const taken = takeOverHost(running, 'ben', 10);

  it('names the new host after a takeover during a game', () => {
    expect(lostHostNotice(taken)).toEqual({ name: 'ben' });
    expect(lostHostNotice(taken, 'host')).toEqual({ name: 'ben' });
  });

  it('is silent after a planned handover, in the lobby and for the next game', () => {
    const handed = handOverHost(running, 'host', 'ben', 10) as PartyRoomState;
    expect(lostHostNotice(handed)).toBeNull();
    expect(lostHostNotice(takeOverHost({ ...running, status: 'lobby' }, 'ben', 10))).toBeNull();
    expect(lostHostNotice({ ...taken, status: 'lobby' })).toBeNull();
    expect(lostHostNotice({ ...taken, statusAt: 11 })).toBeNull();
  });

  it('is silent when the game goes on: another game host, an open-state game or a mirror', () => {
    expect(lostHostNotice(taken, 'anna')).toBeNull();
    for (const activeGame of ['kniffel', 'guessart', 'garticphone', 'storyteller'] as const) {
      expect(lostHostNotice({ ...taken, activeGame })).toBeNull();
    }
    expect(lostHostNotice(takeOverHost(running, 'ben', 10, true))).toBeNull();
  });

  it('survives a state of the new host without it', () => {
    const merged = mergeIncomingState(taken, { ...taken, lostHost: undefined }, 20);
    expect(lostHostNotice(merged)).toEqual({ name: 'ben' });
  });
});
