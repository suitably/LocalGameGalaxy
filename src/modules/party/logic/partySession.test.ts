import { describe, expect, it } from 'vitest';
import { mergeIncomingState } from './partyRoster';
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

  it('keeps the Stammtisch name when a copy without it arrives', () => {
    const named = room([p('h', 0), p('a', 1)], { stammtisch: 'Familie' });
    const plain = room([p('h', 0), p('a', 1)]);
    expect(mergeIncomingState(named, plain, NOW).stammtisch).toBe('Familie');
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

  it('a new host that missed the last launch says what runs', () => {
    const players = [p('h', 0), p('a', 1), p('me', 2)];
    const here = room(players, { status: 'in_game', statusAt: 20, activeGame: 'guessart' });
    const lobby = takeOverHost(room(players, { status: 'lobby', statusAt: 10 }), 'a', NOW);
    expect(mergeIncomingState(here, lobby, NOW)).toMatchObject({ status: 'lobby', statusAt: 10 });
  });

  it('a late copy of an older state does not undo the return to the lobby', () => {
    const players = [p('h', 0), p('me', 1)];
    const back = room(players, { status: 'lobby', statusAt: 20 });
    const stale = room(players, { status: 'in_game', statusAt: 10, activeGame: 'guessart' });
    expect(mergeIncomingState(back, stale, NOW)).toMatchObject({ status: 'lobby', statusAt: 20 });
    // A newer launch still comes through.
    const launch = { ...stale, statusAt: 30 };
    expect(mergeIncomingState(back, launch, NOW)).toMatchObject({ status: 'in_game' });
  });
});
