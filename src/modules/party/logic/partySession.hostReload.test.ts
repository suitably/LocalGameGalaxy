import { describe, expect, it } from 'vitest';
import { createdState } from './partySession';
import type { PartyPlayer, PartyRoomState } from './universalPartyManager';

const player = (id: string, joinedAt: number): PartyPlayer => ({
  id,
  name: id,
  avatarColor: '#fff',
  isHost: id === 'h',
  score: 0,
  joinedAt,
});

describe('createdState (host reload) keeps the running room', () => {
  const previous: PartyRoomState = {
    roomId: 'ROOM',
    hostId: 'h',
    hostEpoch: 2,
    status: 'in_game',
    statusAt: 5000,
    activeGame: 'guessart',
    gameId: 'g1',
    tabletopGameId: null,
    stammtisch: 'Friday',
    left: { kicked: 4000 },
    players: [player('h', 1), player('g', 2)],
    updatedAt: 1,
  };

  it('keeps statusAt and gameId of the running game', () => {
    const { state } = createdState('ROOM', 'h', 'h', previous, 9000);
    expect(state.statusAt).toBe(5000);
    expect(state.gameId).toBe('g1');
  });

  it('keeps the Stammtisch name and the departures', () => {
    const { state } = createdState('ROOM', 'h', 'h', previous, 9000);
    expect(state.stammtisch).toBe('Friday');
    expect(state.left).toEqual({ kicked: 4000 });
  });
});
