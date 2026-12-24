import { describe, expect, it } from 'vitest';
import {
  addPlayerToLobby,
  removePlayerFromLobby,
  renamePlayerInLobby,
} from '../../../modules/player-management';
import { lobbyFromDarts, playersFromLobby } from './dartsLobby';

const game = [
  { id: '1', name: 'Player 1' },
  { id: '2', name: 'Ben' },
];
const lobby = lobbyFromDarts(game);

describe('darts players in the shared player list (#1288)', () => {
  it('opens a game saved with an empty name, which stands for a default one', () => {
    const saved = lobbyFromDarts([
      { id: '1', name: 'Anna' },
      { id: '2', name: ' ' },
    ]);
    expect(saved[1]).toEqual({ id: '2', name: 'Player 2' });
    expect(addPlayerToLobby(saved, 'Ben').players.map((p) => p.name)).toEqual(['Anna', 'Ben']);
  });

  it('a new name keeps the id, so the game goes on', () => {
    const renamed = renamePlayerInLobby(lobby, 1, 'Benno').players;
    const named = addPlayerToLobby(renamed, 'Anna').players;
    expect(playersFromLobby(named, game)).toEqual([
      { id: '1', name: 'Anna' },
      { id: '2', name: 'Benno' },
    ]);
  });

  it('a new player never gets the id of one who was removed', () => {
    const swapped = addPlayerToLobby(removePlayerFromLobby(lobby, 1), 'Player 3').players;
    expect(playersFromLobby(swapped, game).map((p) => p.id)).toEqual(['1', '3']);
  });
});
