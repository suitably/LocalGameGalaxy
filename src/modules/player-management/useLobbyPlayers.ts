import { useCallback, useEffect, useMemo, useState } from 'react';
import { storage } from '../../lib/storage';
import { defaultPlayerNames } from '../../lib/defaultPlayerName';
import type { LobbyPlayerItem, UseLobbyPlayersOptions, UseLobbyPlayersResult } from './types';
import {
  addPlayerToLobby,
  normalizePlayerItem,
  removePlayerFromLobby,
  renamePlayerInLobby,
  togglePlayerRemoteInLobby,
} from './playerLogic';
import { openSharedLobby } from './sharedLobby';

/** The game's own saved list; the first non-empty legacy key wins when it has none. */
const readSavedPlayers = (
  storageKey: string,
  legacyStorageKeys: string[],
): LobbyPlayerItem[] | null => {
  const raw = storage.getJson<unknown>(storageKey, null);
  if (Array.isArray(raw) && raw.length > 0) {
    return raw.map((p) => normalizePlayerItem(p as string | LobbyPlayerItem));
  }
  for (const legacyKey of legacyStorageKeys) {
    const legacyRaw = storage.getJson<unknown>(legacyKey, null);
    if (Array.isArray(legacyRaw) && legacyRaw.length > 0) {
      return legacyRaw.map((p, idx) => normalizePlayerItem(p as string | LobbyPlayerItem, idx > 0));
    }
  }
  return null;
};

export const useLobbyPlayers = (options: UseLobbyPlayersOptions): UseLobbyPlayersResult => {
  const {
    storageKey,
    defaultPlayers = defaultPlayerNames(2).map((name) => ({ name })),
    minPlayers = 2,
    maxPlayers,
    legacyStorageKeys = [],
    shared = false,
  } = options;

  const [sharedLobby] = useState(() =>
    shared
      ? openSharedLobby(
          {
            minPlayers,
            maxPlayers,
            defaults: defaultPlayers.map((p) => normalizePlayerItem(p)),
            scope: storageKey,
          },
          readSavedPlayers(storageKey, legacyStorageKeys),
        )
      : null,
  );

  const [players, setPlayers] = useState<LobbyPlayerItem[]>(
    () =>
      sharedLobby?.players ??
      readSavedPlayers(storageKey, legacyStorageKeys) ??
      defaultPlayers.map((p) => normalizePlayerItem(p)),
  );

  // Persist whenever players or storageKey changes
  useEffect(() => {
    if (sharedLobby) sharedLobby.save(players);
    else storage.setJson(storageKey, players);
  }, [players, storageKey, sharedLobby]);

  const addPlayer = useCallback(
    (name: string, isRemote = false): boolean => {
      const result = addPlayerToLobby(players, name, { isRemote, maxPlayers });
      if (!result.success) {
        return false;
      }
      setPlayers(result.players);
      return true;
    },
    [players, maxPlayers],
  );

  const removePlayer = useCallback((nameOrIndex: string | number) => {
    setPlayers((prev) => removePlayerFromLobby(prev, nameOrIndex));
  }, []);

  const renamePlayer = useCallback(
    (index: number, name: string): boolean => {
      const result = renamePlayerInLobby(players, index, name);
      if (result.success) setPlayers(result.players);
      return result.success;
    },
    [players],
  );

  const togglePlayerRemote = useCallback((name: string) => {
    setPlayers((prev) => togglePlayerRemoteInLobby(prev, name));
  }, []);

  const hasMinPlayers = useMemo(() => players.length >= minPlayers, [players.length, minPlayers]);

  const canAddMore = useMemo(
    () => maxPlayers === undefined || players.length < maxPlayers,
    [players.length, maxPlayers],
  );

  return {
    players,
    addPlayer,
    removePlayer,
    renamePlayer,
    togglePlayerRemote,
    setPlayers,
    hasMinPlayers,
    canAddMore,
    minPlayers,
    maxPlayers,
  };
};
