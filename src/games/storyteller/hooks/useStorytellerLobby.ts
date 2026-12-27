import { useCallback, useEffect, useState } from 'react';
import { defaultPlayerNames } from '../../../lib/defaultPlayerName';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import { useAsyncResource } from '../../../hooks/useAsyncResource';
import { ensureRoomKey } from '../../../modules/sync/roomKeys';
import { LocalStoryEngine } from '../logic/engine';
import { deleteStoryGame } from '../logic/repository';
import { forgetStoryDraft } from '../logic/storyDraft';
import { storyTurnPushes } from '../logic/storyTurnNotify';
import { DEFAULT_MODIFIER_SETTINGS } from '../logic/modifiers';
import { isStoredModifiers } from '../logic/persistedModifiers';
import { useLobbyPlayers } from '../../../modules/player-management';
import type { LobbyPlayerItem } from '../../../modules/player-management';
import type { StoryGameRecord, StoryModifierSettings } from '../types';

export type StoryLobbyPlayerItem = LobbyPlayerItem;

export const useStorytellerLobby = () => {
  const {
    players: lobbyPlayers,
    addPlayer,
    removePlayer,
    renamePlayer,
    togglePlayerRemote,
    hasMinPlayers,
  } = useLobbyPlayers({
    shared: true,
    storageKey: STORAGE_KEYS.STORYTELLER_LOBBY_PLAYERS,
    defaultPlayers: defaultPlayerNames(2).map((name) => ({ name })),
    minPlayers: 2,
  });

  const [modifiers, setModifiers] = useState<StoryModifierSettings>(() => {
    const raw = storage.getValidated(
      STORAGE_KEYS.STORYTELLER_LOBBY_MODIFIERS,
      isStoredModifiers,
      DEFAULT_MODIFIER_SETTINGS,
    );
    return {
      blindMode: { ...DEFAULT_MODIFIER_SETTINGS.blindMode, ...raw?.blindMode },
      timeAttack: { ...DEFAULT_MODIFIER_SETTINGS.timeAttack, ...raw?.timeAttack },
      wordRoulette: { ...DEFAULT_MODIFIER_SETTINGS.wordRoulette, ...raw?.wordRoulette },
    };
  });

  useEffect(() => {
    storage.setJson(STORAGE_KEYS.STORYTELLER_LOBBY_MODIFIERS, modifiers);
  }, [modifiers]);

  const listGames = useCallback(
    () =>
      LocalStoryEngine.listGames().catch((err: unknown) => {
        console.error('Failed to list Storyteller games', err);
        throw err;
      }),
    [],
  );
  const {
    data: activeGames,
    loading: loadingGames,
    reload: loadActiveGames,
  } = useAsyncResource<StoryGameRecord[]>(listGames, []);

  const updateModifier = <K extends keyof StoryModifierSettings>(
    key: K,
    patch: Partial<StoryModifierSettings[K]>,
  ) => {
    setModifiers((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        ...patch,
      },
    }));
  };

  const createGame = async (options: {
    name?: string;
    language: string;
    modifiers: StoryModifierSettings;
  }): Promise<StoryGameRecord> => {
    if (!hasMinPlayers) {
      throw new Error('At least 2 players required');
    }
    const record = await LocalStoryEngine.createGame({
      name: options.name,
      players: lobbyPlayers,
      language: options.language,
      modifiers: options.modifiers,
    });
    ensureRoomKey(record.id, 'local'); // the game's mailbox is end-to-end encrypted (ADR 0009)

    await loadActiveGames();
    return record;
  };

  const deleteGame = async (id: string) => {
    await deleteStoryGame(id);
    storyTurnPushes.forget(id);
    forgetStoryDraft(id);
    await loadActiveGames();
  };

  return {
    lobbyPlayers,
    modifiers,
    activeGames,
    loadingGames,
    addPlayer,
    removePlayer,
    renamePlayer,
    togglePlayerRemote,
    hasMinPlayers,
    updateModifier,
    createGame,
    deleteGame,
    loadActiveGames,
  };
};
