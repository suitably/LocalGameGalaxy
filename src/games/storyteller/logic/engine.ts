import {
  commitTurn,
  createStoryGame,
  fetchEntriesForGame,
  getStoryGame,
  listStoryGames,
  replaceStoryGame,
  updateStoryGame,
  upsertEntry,
  upsertGame,
} from './repository';
import { evaluateRouletteWords } from './modifiers';
import { nextTurn, pastStoredTurn } from './storyTurn';
import type {
  StoryEntry,
  StoryPlayer,
  StoryGameRecord,
  StoryGameSnapshot,
  StoryModifierSettings,
  StoryTurnOptions,
} from '../types';
import { isGameBaseSnapshotNewer } from '../../../lib/utils/turnAssignment';
import {
  applyPlayerChange,
  mergeSnapshotPlayers,
  type PlayerChange,
  unsentNames,
} from '../../../modules/player-management';

export const isStorySnapshotNewer = (
  snapshot: StoryGameSnapshot,
  existingGame: StoryGameRecord,
  existingEntries: StoryEntry[],
): boolean => {
  if (snapshot.game.turnNumber > existingGame.turnNumber) return true;
  if (snapshot.game.turnNumber < existingGame.turnNumber) return false;

  if (snapshot.entries.length > existingEntries.length) return true;
  if (snapshot.entries.length < existingEntries.length) return false;

  if (snapshot.game.status === 'completed' && existingGame.status !== 'completed') {
    return true;
  }

  const baseResult = isGameBaseSnapshotNewer(snapshot.game, existingGame, {
    comparePlayers: false,
  });
  if (baseResult !== null) {
    return baseResult;
  }

  return false;
};

/** The stored story, repaired if an interrupted submit left it behind its own entries. */
const loadStory = async (gameId: string): Promise<StoryGameSnapshot | null> => {
  const game = await getStoryGame(gameId);
  if (!game) return null;
  const entries = await fetchEntriesForGame(gameId);
  if (pastStoredTurn(game, entries) === game) return { game, entries };
  return {
    game: await updateStoryGame(gameId, (current) => pastStoredTurn(current, entries)),
    entries,
  };
};

export const LocalStoryEngine = {
  async createGame(payload: {
    name?: string;
    players: (string | { name: string; isRemote?: boolean })[];
    language?: string;
    modifiers?: StoryModifierSettings;
  }): Promise<StoryGameRecord> {
    return createStoryGame(payload);
  },

  async getGameSnapshot(gameId: string): Promise<StoryGameSnapshot> {
    const story = await loadStory(gameId);
    if (!story) {
      throw new Error(`Story game ${gameId} not found`);
    }
    return story;
  },

  async listGames(): Promise<StoryGameRecord[]> {
    return listStoryGames();
  },

  /** Renames the story or changes players; both are applied to the story as it is stored now. */
  async updateGameDetails(
    gameId: string,
    payload: { name?: string; players?: PlayerChange<StoryPlayer> },
  ): Promise<StoryGameSnapshot> {
    const game = await getStoryGame(gameId);
    if (!game) {
      throw new Error(`Story game ${gameId} not found`);
    }

    const updatedGame = await updateStoryGame(gameId, (current) => {
      const name = payload.name !== undefined ? payload.name.trim() || undefined : current.name;
      const players = applyPlayerChange(current.players, payload.players ?? []);
      if (name === current.name && players === current.players) return current;
      const changed = { ...current, name, players };
      unsentNames.note(current, changed);
      return changed;
    });

    const entries = await fetchEntriesForGame(gameId);
    return { game: updatedGame, entries };
  },

  async submitTurn(
    gameId: string,
    payload: { text: string } & StoryTurnOptions,
  ): Promise<StoryGameSnapshot> {
    const game = await getStoryGame(gameId);
    if (!game) {
      throw new Error(`Story game ${gameId} not found`);
    }
    if (game.status !== 'writing') {
      throw new Error('Story is not in writing state');
    }

    const rawText = payload.text.trim();
    if (!rawText) {
      throw new Error('Story text cannot be empty');
    }

    // Validate Word Roulette if active; a turn that ran out of time passes on without its words
    if (
      !payload.timedOut &&
      game.options.modifiers.wordRoulette.enabled &&
      game.currentRequiredWords
    ) {
      const evaluation = evaluateRouletteWords(rawText, game.currentRequiredWords);
      const missing = evaluation.filter((e) => !e.matched);
      if (missing.length > 0) {
        throw new Error(
          `Missing required roulette words: ${missing.map((m) => m.word).join(', ')}`,
        );
      }
    }

    const activePlayer = game.players[game.currentPlayerIndex] || {
      id: 'unknown',
      name: 'Unknown Player',
    };

    const words = rawText.split(/\s+/).filter(Boolean);
    const wordCount = words.length;

    const updatedGame = await commitTurn(
      {
        gameId,
        turnNumber: game.turnNumber,
        authorId: activePlayer.id,
        authorName: activePlayer.name,
        text: rawText,
        wordCount,
        submittedAt: new Date().toISOString(),
        requiredWords: game.currentRequiredWords,
        timeSpentSeconds: payload.timeSpentSeconds,
      },
      (current) => nextTurn(current, wordCount),
    );

    const entries = await fetchEntriesForGame(gameId);
    return { game: updatedGame, entries };
  },

  async finishStory(gameId: string): Promise<StoryGameSnapshot> {
    const game = await getStoryGame(gameId);
    if (!game) {
      throw new Error(`Story game ${gameId} not found`);
    }

    const updatedGame = await updateStoryGame(gameId, (current) => ({
      ...current,
      status: 'completed',
    }));

    const entries = await fetchEntriesForGame(gameId);
    return { game: updatedGame, entries };
  },

  async importSnapshot(received: StoryGameSnapshot): Promise<{
    game: StoryGameRecord;
    entries: StoryEntry[];
    updated: boolean;
    /** Players another device took a seat for with this snapshot. */
    joined?: StoryPlayer[];
    /** The stored story knows more than the snapshot: the others need it. */
    ahead?: boolean;
  }> {
    if (!received || !received.game) {
      throw new Error('Invalid story snapshot');
    }
    const snapshot = { ...received, game: pastStoredTurn(received.game, received.entries) };

    const stored = await loadStory(snapshot.game.id);
    if (!stored) {
      await upsertGame(snapshot.game);
      for (const entry of snapshot.entries || []) {
        await upsertEntry(entry);
      }
      return { game: snapshot.game, entries: snapshot.entries || [], updated: true };
    }

    const { game: existing, entries: existingEntries } = stored;

    // Compared and merged with the story as stored at the write: a player may be renamed or
    // invited here at this moment.
    let isNewer!: boolean;
    let renamed = false;
    let merged!: ReturnType<typeof mergeSnapshotPlayers<StoryPlayer>>;
    const game = await replaceStoryGame(existing.id, (current) => {
      isNewer = isStorySnapshotNewer(snapshot, current, existingEntries);
      // Story entries come from a newer snapshot; each player's seat from whichever side changed it last.
      merged = mergeSnapshotPlayers(current.players || [], snapshot.game.players || [], isNewer);
      if (isNewer) {
        const incoming = { ...snapshot.game, players: merged.players };
        const named = unsentNames.applyTo(incoming);
        renamed = named !== incoming;
        return named;
      }
      // An older snapshot may still carry a newer seat (a player joined or was invited).
      return merged.changed
        ? { ...current, players: merged.players, updatedAt: new Date().toISOString() }
        : current;
    });
    if (isNewer) {
      // Reuse the id of an existing entry for the same turn so no turn is stored twice.
      const idByTurn = new Map(existingEntries.map((e) => [e.turnNumber, e.id]));
      const entries = (snapshot.entries || []).map((e) => ({
        ...e,
        id: idByTurn.get(e.turnNumber) ?? e.id,
      }));
      for (const entry of entries) {
        await upsertEntry(entry);
      }
      return {
        game,
        entries,
        updated: true,
        joined: merged.joined,
        ahead: merged.ahead || renamed,
      };
    }
    const entries = existingEntries;
    const ahead =
      merged.ahead ||
      isStorySnapshotNewer({ game, entries }, snapshot.game, snapshot.entries || []);
    return merged.changed
      ? { game, entries, updated: true, joined: merged.joined, ahead }
      : { game, entries, updated: false, ahead };
  },
};
