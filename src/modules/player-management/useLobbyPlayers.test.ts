import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, it, expect } from 'vitest';
import { storage, STORAGE_KEYS } from '../../lib/storage';
import { openSharedLobby } from './sharedLobby';
import type { LobbyPlayerItem, UseLobbyPlayersOptions } from './types';
import { useLobbyPlayers } from './useLobbyPlayers';
import {
  addPlayerToLobby,
  removePlayerFromLobby,
  togglePlayerRemoteInLobby,
  normalizePlayerItem,
} from './playerLogic';

describe('Player Management Logic', () => {
  describe('normalizePlayerItem', () => {
    it('converts string to LobbyPlayerItem with defaultRemote', () => {
      expect(normalizePlayerItem('Alice', false)).toEqual({ name: 'Alice', isRemote: false });
      expect(normalizePlayerItem('  Bob  ', true)).toEqual({ name: 'Bob', isRemote: true });
    });

    it('cleans existing LobbyPlayerItem object', () => {
      expect(normalizePlayerItem({ name: ' Charlie ' })).toEqual({
        name: 'Charlie',
        isRemote: false,
      });
      expect(normalizePlayerItem({ name: 'David', isRemote: true })).toEqual({
        name: 'David',
        isRemote: true,
      });
    });
  });

  describe('addPlayerToLobby', () => {
    const initialPlayers = [
      { name: 'Spieler 1', isRemote: false },
      { name: 'Spieler 2', isRemote: false },
    ];

    it('adds a valid new player', () => {
      const result = addPlayerToLobby(initialPlayers, 'Spieler 3');
      expect(result.success).toBe(true);
      expect(result.players).toHaveLength(3);
      expect(result.players[2]).toEqual({ name: 'Spieler 3', isRemote: false });
    });

    it('rejects empty or whitespace-only names', () => {
      const result = addPlayerToLobby(initialPlayers, '   ');
      expect(result.success).toBe(false);
      expect(result.reason).toBe('empty');
      expect(result.players).toEqual(initialPlayers);
    });

    it('rejects case-insensitive duplicate names', () => {
      const result1 = addPlayerToLobby(initialPlayers, 'spieler 1');
      expect(result1.success).toBe(false);
      expect(result1.reason).toBe('duplicate');

      const result2 = addPlayerToLobby(initialPlayers, 'SPIELER 2  ');
      expect(result2.success).toBe(false);
      expect(result2.reason).toBe('duplicate');
    });

    it('respects maxPlayers option', () => {
      const result = addPlayerToLobby(initialPlayers, 'Spieler 3', { maxPlayers: 2 });
      expect(result.success).toBe(false);
      expect(result.reason).toBe('max_reached');
    });
  });

  describe('removePlayerFromLobby', () => {
    const initialPlayers = [
      { name: 'Spieler 1', isRemote: false },
      { name: 'Spieler 2', isRemote: false },
      { name: 'Spieler 3', isRemote: true },
    ];

    it('allows removing Spieler 1 and Spieler 2 down to 0 players', () => {
      // Step 1: Remove Spieler 1
      const step1 = removePlayerFromLobby(initialPlayers, 'Spieler 1');
      expect(step1).toEqual([
        { name: 'Spieler 2', isRemote: false },
        { name: 'Spieler 3', isRemote: true },
      ]);

      // Step 2: Remove Spieler 2
      const step2 = removePlayerFromLobby(step1, 'Spieler 2');
      expect(step2).toEqual([{ name: 'Spieler 3', isRemote: true }]);

      // Step 3: Remove Spieler 3 -> 0 players remaining!
      const step3 = removePlayerFromLobby(step2, 'Spieler 3');
      expect(step3).toEqual([]);
    });

    it('removes player by index', () => {
      const result = removePlayerFromLobby(initialPlayers, 1);
      expect(result).toEqual([
        { name: 'Spieler 1', isRemote: false },
        { name: 'Spieler 3', isRemote: true },
      ]);
    });

    it('handles case-insensitive and trimmed name removals', () => {
      const result = removePlayerFromLobby(initialPlayers, '  spieler 2  ');
      expect(result).toEqual([
        { name: 'Spieler 1', isRemote: false },
        { name: 'Spieler 3', isRemote: true },
      ]);
    });
  });

  describe('togglePlayerRemoteInLobby', () => {
    const initialPlayers = [
      { name: 'Alice', isRemote: false },
      { name: 'Bob', isRemote: true },
    ];

    it('toggles remote state back and forth', () => {
      const toggledAlice = togglePlayerRemoteInLobby(initialPlayers, 'alice');
      expect(toggledAlice[0].isRemote).toBe(true);

      const toggledBob = togglePlayerRemoteInLobby(initialPlayers, 'Bob');
      expect(toggledBob[1].isRemote).toBe(false);
    });
  });
});

/** First render of the hook; the tests run without a DOM, so effects do not run here. */
const firstPlayers = (options: UseLobbyPlayersOptions): LobbyPlayerItem[] => {
  let players: LobbyPlayerItem[] = [];
  const Probe = () => {
    players = useLobbyPlayers(options).players;
    return null;
  };
  renderToStaticMarkup(createElement(Probe));
  return players;
};

const OLD_KEY = STORAGE_KEYS.IMPOSTER_SETUP_PLAYERS;
const LEGACY_KEY = STORAGE_KEYS.GUESSART_LOBBY_PLAYERS_LEGACY;
const names = (players: LobbyPlayerItem[]) => players.map((p) => p.name);
const local = (...list: string[]) => list.map((name) => ({ name, isRemote: false }));

describe('useLobbyPlayers', () => {
  beforeEach(() => {
    [STORAGE_KEYS.LOCAL_ROSTER, OLD_KEY, LEGACY_KEY].forEach((key) => storage.remove(key));
  });

  it('without the option reads its own key and ignores the shared roster', () => {
    storage.setJson(STORAGE_KEYS.LOCAL_ROSTER, [{ name: 'Shared' }]);
    const options = { storageKey: OLD_KEY, legacyStorageKeys: [LEGACY_KEY], defaultPlayers: ['X'] };
    expect(firstPlayers(options)).toEqual(local('X'));
    storage.setJson(LEGACY_KEY, ['Me', 'Friend']);
    expect(firstPlayers(options)).toEqual([
      { name: 'Me', isRemote: false },
      { name: 'Friend', isRemote: true },
    ]);
    storage.setJson(OLD_KEY, local('Ada'));
    expect(firstPlayers(options)).toEqual(local('Ada'));
  });

  it('shared mode shows the shared roster, else the old list, else the defaults', () => {
    const options = { storageKey: OLD_KEY, defaultPlayers: ['X', 'Y', 'Z'], shared: true };
    expect(names(firstPlayers(options))).toEqual(['X', 'Y', 'Z']);
    storage.setJson(OLD_KEY, local('Ada', 'Bob'));
    expect(names(firstPlayers(options))).toEqual(['Ada', 'Bob']);
    storage.setJson(STORAGE_KEYS.LOCAL_ROSTER, [{ name: 'Cleo' }, { name: 'Dan' }]);
    expect(names(firstPlayers(options))).toEqual(['Cleo', 'Dan']);
  });
});

describe('openSharedLobby', () => {
  const view = {
    minPlayers: 2,
    maxPlayers: 3,
    defaults: local('Player 1', 'Player 2'),
    scope: OLD_KEY,
  };
  const stored = () => storage.getJson<unknown>(STORAGE_KEYS.LOCAL_ROSTER, null);

  beforeEach(() => {
    [STORAGE_KEYS.LOCAL_ROSTER, OLD_KEY].forEach((key) => storage.remove(key));
  });

  it('takes the old list over once, in full, and leaves the old key alone', () => {
    const old = local('Ada', 'Bob', 'Cleo', 'Dan');
    storage.setJson(OLD_KEY, old);
    const lobby = openSharedLobby(view, old);
    expect(stored()).toBeNull();
    lobby.save(lobby.players);
    expect(stored()).toEqual([{ name: 'Ada' }, { name: 'Bob' }, { name: 'Cleo' }, { name: 'Dan' }]);
    lobby.save(local('Ada'));
    expect(storage.getJson(OLD_KEY, null)).toEqual(old);
    expect(names(openSharedLobby(view, old).players)).toEqual(['Ada', 'Dan']);
  });

  it('does not bring the old list back after the roster was cleared', () => {
    const lobby = openSharedLobby(view, local('Ada', 'Bob'));
    lobby.save([]);
    expect(stored()).toEqual([]);
    expect(names(openSharedLobby(view, local('Ada', 'Bob')).players)).toEqual([
      'Player 1',
      'Player 2',
    ]);
  });

  it('opening a game stores neither defaults nor an old list made of defaults', () => {
    const fresh = openSharedLobby(view, null);
    fresh.save(fresh.players);
    const onlyDefaults = openSharedLobby(view, local('Spieler 1', 'Spieler 2', 'Spieler 3'));
    expect(names(onlyDefaults.players)).toEqual(['Spieler 1', 'Spieler 2', 'Spieler 3']);
    onlyDefaults.save(onlyDefaults.players);
    expect(stored()).toBeNull();
  });

  it('keeps hidden players over several edits', () => {
    storage.setJson(
      STORAGE_KEYS.LOCAL_ROSTER,
      ['Ada', 'Bob', 'Cleo', 'Dan'].map((name) => ({ name })),
    );
    const lobby = openSharedLobby(view, null);
    lobby.save(local('Ada', 'Bob'));
    lobby.save(local('Ada', 'Bob', 'Eve'));
    expect(stored()).toEqual(['Ada', 'Bob', 'Eve', 'Dan'].map((name) => ({ name })));
  });

  it('stores a remote flag for its own game only', () => {
    const lobby = openSharedLobby(view, null);
    lobby.save([
      { name: 'Ada', isRemote: false },
      { name: 'Bob', isRemote: true },
    ]);
    expect(openSharedLobby(view, null).players[1]).toEqual({ name: 'Bob', isRemote: true });
    expect(openSharedLobby({ ...view, scope: 'other' }, null).players).toEqual(local('Ada', 'Bob'));
  });
});
