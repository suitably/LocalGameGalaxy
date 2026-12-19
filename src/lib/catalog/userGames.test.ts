import { describe, expect, it, vi } from 'vitest';
import type { UserGameSummary } from './types';

const game: UserGameSummary = {
  id: 'g1',
  name: 'Mine',
  minPlayers: 2,
  maxPlayers: 4,
  cardCount: 10,
  supportedModes: ['party_multi_device'],
};

vi.mock('./entries', () => ({
  CATALOG: [],
  ROUTE_GAMES: [],
  USER_GAME_SOURCES: [{ gameType: 'tabletop', list: async () => [game] }],
}));

describe('listUserGames', () => {
  it('lists the games of the matching source', async () => {
    const { listUserGames } = await import('./views');
    expect(await listUserGames('tabletop')).toEqual([game]);
  });

  it('is empty for a game type without a source', async () => {
    const { listUserGames } = await import('./views');
    expect(await listUserGames('werewolf')).toEqual([]);
  });
});
