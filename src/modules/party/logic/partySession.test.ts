import { describe, expect, it } from 'vitest';
import {
  HEARING_GAP_MS,
  createdState,
  hearingSince,
  joinedState,
  takeOverHost,
} from './partySession';
import type { PartyPlayer, PartyRoomState } from './universalPartyManager';

const p = (id: string, slot: number, extra: Partial<PartyPlayer> = {}): PartyPlayer => ({
  id,
  name: id,
  avatarColor: 'red',
  isHost: id === 'h',
  score: 0,
  joinedAt: 1,
  slot,
  ...extra,
});
const room = (players: PartyPlayer[], extra: Partial<PartyRoomState> = {}): PartyRoomState => ({
  roomId: 'R',
  hostId: 'h',
  status: 'lobby',
  activeGame: null,
  players,
  updatedAt: 1,
  ...extra,
});
const NOW = 100_000;

describe('partySession (#467 S2)', () => {
  it('creates and joins a room', () => {
    const { state } = createdState('R', 'h', 'Hana', null, 5);
    expect(state).toMatchObject({ roomId: 'R', hostId: 'h', hostEpoch: 0, status: 'lobby' });
    expect(state.players.map((x) => x.id)).toEqual(['h']);
    const joined = joinedState('R', { myId: 'g', name: 'Gina', isRoomCreator: false }, state, 6);
    expect(joined.state.hostId).toBe('h');
    expect(joined.state.players.map((x) => x.id).sort()).toEqual(['g', 'h']);
    expect(joined.player.isHost).toBe(false);
  });

  it('re-opening a room that somebody else hosted marks one host', () => {
    const known = room([p('h', 0), p('g', 1)]);
    const { state, host } = createdState('R', 'g', 'Gina', known, 5);
    expect(state.players.filter((x) => x.isHost).map((x) => x.id)).toEqual(['g']);
    expect(host).toMatchObject({ id: 'g', isHost: true });
  });

  it('the host can watch and stays host (#658)', () => {
    const { state } = createdState('R', 'h', 'Hana', null, 5);
    const watching = joinedState(
      'R',
      { myId: 'h', name: 'Hana', spectator: true, isRoomCreator: true },
      state,
      6,
    );
    expect(watching.state.hostId).toBe('h');
    expect(watching.player).toMatchObject({ isHost: true, spectator: true });
  });

  it('an outage of this device restarts its hearing, so it waits for the host again', () => {
    // Pings every 3 s: hearing goes on.
    expect(hearingSince(10, NOW - 3000, NOW)).toBe(10);
    // Back after 30 s without any message: hearing starts now.
    expect(hearingSince(10, NOW - 30_000, NOW)).toBe(NOW);
    expect(hearingSince(10, NOW - HEARING_GAP_MS - 1, NOW)).toBe(NOW);
  });

  it('a takeover raises the epoch', () => {
    const after = takeOverHost(room([p('h', 0), p('a', 1)]), 'a', NOW);
    expect(after).toMatchObject({ hostId: 'a', hostEpoch: 1 });
    expect(after.players.find((x) => x.id === 'a')?.isHost).toBe(true);
  });
});
