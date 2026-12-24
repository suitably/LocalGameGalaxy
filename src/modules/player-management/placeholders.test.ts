/** Default names give way to real ones, and every name can be changed (#1288). */
import { beforeEach, describe, expect, it } from 'vitest';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import { addPlayerToLobby, isPlaceholder, renamePlayerInLobby } from './playerLogic';
import { openSharedLobby } from './sharedLobby';
import type { LobbyPlayerItem } from './types';

const local = (...list: string[]): LobbyPlayerItem[] =>
  list.map((name) => ({ name, isRemote: false }));
const names = (players: LobbyPlayerItem[]) => players.map((p) => p.name);
const addAll = (players: LobbyPlayerItem[], added: string[], maxPlayers?: number) =>
  added.reduce((list, name) => addPlayerToLobby(list, name, { maxPlayers }).players, players);

describe('adding a name', () => {
  it('replaces the placeholders in order, then appends', () => {
    const fresh = local('Player 1', 'Player 2', 'Player 3');
    expect(names(addAll(fresh, ['Anna']))).toEqual(['Anna', 'Player 2', 'Player 3']);
    expect(names(addAll(fresh, ['Anna', 'Ben', 'Cleo']))).toEqual(['Anna', 'Ben', 'Cleo']);
    expect(names(addAll(fresh, ['Anna', 'Ben', 'Cleo', 'Dan']))).toHaveLength(4);
  });

  it('replaces placeholders of either language, also in a full list', () => {
    const full = local('Spieler 1', 'Ben');
    expect(names(addAll(full, ['Anna', 'Cleo'], 2))).toEqual(['Anna', 'Ben']);
    expect(addPlayerToLobby(local('Anna', 'Ben'), 'Cleo', { maxPlayers: 2 }).reason).toBe(
      'max_reached',
    );
  });

  it('keeps a default name somebody typed', () => {
    const typed = addAll(local('Player 1', 'Player 2'), ['player 1']);
    expect(names(typed)).toEqual(['player 1', 'Player 2']);
    expect(typed.map(isPlaceholder)).toEqual([false, true]);
    expect(names(addAll(typed, ['Anna', 'Ben']))).toEqual(['player 1', 'Anna', 'Ben']);
    // A further default name is one more player, not a new name for the first one.
    expect(names(addAll(local('Player 1', 'Player 2'), ['Player 3', 'Anna']))).toEqual([
      'Anna',
      'Player 2',
      'Player 3',
    ]);
    expect(addPlayerToLobby(typed, 'Player 1').reason).toBe('duplicate');
  });

  it('keeps the id of the player behind a placeholder', () => {
    const running = [
      { name: 'Player 1', id: 'a' },
      { name: 'Ben', id: 'b' },
    ];
    expect(addAll(running, ['Anna', 'Cleo']).map((p) => p.id)).toEqual(['a', 'b', undefined]);
  });
});

describe('renamePlayerInLobby', () => {
  it('changes the name in place and trims it', () => {
    const players = [
      { name: 'Anna', id: 'a' },
      { name: 'Ben', isRemote: true },
    ];
    expect(renamePlayerInLobby(players, 0, ' Anne ').players[0]).toMatchObject({
      name: 'Anne',
      id: 'a',
    });
    expect(renamePlayerInLobby(players, 1, 'BEN').players[1]).toMatchObject({
      name: 'BEN',
      isRemote: true,
    });
  });

  it('rejects empty and taken names and unknown players', () => {
    const players = local('Anna', 'Ben');
    expect(renamePlayerInLobby(players, 0, ' ')).toMatchObject({ success: false, reason: 'empty' });
    expect(renamePlayerInLobby(players, 0, 'ben').reason).toBe('duplicate');
    expect(renamePlayerInLobby(players, 5, 'Cleo')).toEqual({ success: false, players });
  });

  it('leaves an untouched placeholder one, and a chosen default name is kept', () => {
    const players = local('Player 1', 'Anna');
    expect(isPlaceholder(renamePlayerInLobby(players, 0, 'Player 1').players[0])).toBe(true);
    expect(isPlaceholder(renamePlayerInLobby(players, 1, 'Player 7').players[1])).toBe(false);
  });
});

describe('the shared list', () => {
  const view = {
    minPlayers: 3,
    maxPlayers: 20,
    defaults: local('Player 1', 'Player 2', 'Player 3'),
    scope: 'imposter',
  };
  const stored = () => storage.getJson<unknown>(STORAGE_KEYS.LOCAL_ROSTER, null);
  beforeEach(() => storage.remove(STORAGE_KEYS.LOCAL_ROSTER));

  it('three names in a fresh setup are three players, in the next game too', () => {
    const lobby = openSharedLobby(view, null);
    let players = lobby.players;
    for (const name of ['Anna', 'Ben', 'Cleo']) {
      players = addPlayerToLobby(players, name, { maxPlayers: 20 }).players;
      lobby.save(players);
    }
    expect(stored()).toEqual([{ name: 'Anna' }, { name: 'Ben' }, { name: 'Cleo' }]);
    const next = openSharedLobby({ ...view, minPlayers: 2, scope: 'cards' }, null);
    expect(names(next.players)).toEqual(['Anna', 'Ben', 'Cleo']);
  });

  it('remembers that a default name was typed', () => {
    const lobby = openSharedLobby(view, null);
    lobby.save(addPlayerToLobby(lobby.players, 'Player 1').players);
    const again = openSharedLobby(view, null).players;
    expect(names(addAll(again, ['Anna']))).toEqual(['Player 1', 'Anna', 'Player 3']);
  });

  it('a list saved before placeholders existed gives them up as well', () => {
    storage.setJson(STORAGE_KEYS.LOCAL_ROSTER, [{ name: 'Player 1' }, { name: 'Ben' }]);
    const { players } = openSharedLobby({ ...view, minPlayers: 2 }, null);
    expect(names(players)).toEqual(['Player 1', 'Ben']);
    expect(names(addAll(players, ['Anna']))).toEqual(['Anna', 'Ben']);
  });

  it('a renamed player stays at the other device in the games that say so', () => {
    storage.setJson(STORAGE_KEYS.LOCAL_ROSTER, [
      { name: 'Anna', remoteIn: ['guessart'] },
      { name: 'Player 2', remoteIn: ['guessart'] },
    ]);
    const lobby = openSharedLobby({ ...view, minPlayers: 2 }, null);
    const renamed = renamePlayerInLobby(lobby.players, 0, 'Anne').players;
    lobby.save(renamed);
    // Somebody new in the place of a placeholder is not the player who was away.
    lobby.save(addPlayerToLobby(renamed, 'Ben').players);
    expect(stored()).toEqual([{ name: 'Anne', remoteIn: ['guessart'] }, { name: 'Ben' }]);
  });
});
