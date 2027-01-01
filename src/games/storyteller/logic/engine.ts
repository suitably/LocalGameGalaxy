import {
  commitTurn,
  createStoryGame,
  fetchEntriesForGame,
  getStoryGame,
  listStoryGames,
  updateStoryGame,
  writeStoryWithEntries,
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
import { KeyedQueue } from '../../../lib/keyedQueue';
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

interface StoryImportResult {
  game: StoryGameRecord;
  entries: StoryEntry[];
  updated: boolean;
  /** Players another device took a seat for with this snapshot. */
  joined?: StoryPlayer[];
  /** The stored story knows more than the snapshot: the others need it. */
  ahead?: boolean;
}

/** Imports of one game, one after the other: each compares with what the one before stored (#1490). */
const imports = new KeyedQueue();

export const LocalStoryEngine = {
  async createGame(payload: {
    name?: string;
    players: (string | { name: string; isRemote?: boolean })[];
    language?: string;
    modifiers?: StoryModifierSettings;
  }): Promise<StoryGameRecord> {
    return createStoryGame(payload);
  },

  /** `null` for a story this device does not have; rejects only when its storage fails. */
  findGameSnapshot: loadStory,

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
    if (game.players.length === 0) {
      throw new Error('Story has no players');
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

  async importSnapshot(snapshot: StoryGameSnapshot): Promise<StoryImportResult> {
    if (!snapshot || !snapshot.game) {
      throw new Error('Invalid story snapshot');
    }
    return imports.run(snapshot.game.id, () => importInTurn(snapshot));
  },
};

async function importInTurn(sent: StoryGameSnapshot): Promise<StoryImportResult> {
  const snapshot = { ...sent, game: pastStoredTurn(sent.game, sent.entries) };
  const { id } = snapshot.game;
  await loadStory(id); // repairs a story left behind its own entries before it is compared

  // Compared and merged with the story as stored at the write: a player may be renamed or
  // invited here at this moment. Story and turns are stored together or not at all (#2533).
  let entries!: StoryEntry[];
  let isNewer!: boolean;
  let renamed = false;
  let merged!: ReturnType<typeof mergeSnapshotPlayers<StoryPlayer>>;
  const game = await writeStoryWithEntries(id, (current, stored) => {
    // Reuse the id of an existing entry for the same turn so no turn is stored twice.
    const idByTurn = new Map(stored.map((e) => [e.turnNumber, e.id]));
    const received = (snapshot.entries || []).map((e) => ({
      ...e,
      id: idByTurn.get(e.turnNumber) ?? e.id,
    }));
    if (!current) {
      entries = received;
      isNewer = true;
      merged = { players: snapshot.game.players, changed: true, joined: [], ahead: false };
      return { game: snapshot.game, entries };
    }
    isNewer = isStorySnapshotNewer(snapshot, current, stored);
    entries = isNewer ? received : stored;
    // Story entries come from a newer snapshot; each player's seat from whichever side changed it last.
    merged = mergeSnapshotPlayers(current.players || [], snapshot.game.players || [], isNewer);
    if (isNewer) {
      const incoming = { ...snapshot.game, players: merged.players };
      const named = unsentNames.applyTo(incoming);
      renamed = named !== incoming;
      return { game: named, entries };
    }
    // An older snapshot may still carry a newer seat (a player joined or was invited).
    const game = merged.changed
      ? { ...current, players: merged.players, updatedAt: new Date().toISOString() }
      : current;
    return { game, entries: [] };
  });
  if (isNewer) {
    return {
      game,
      entries,
      updated: true,
      joined: merged.joined,
      ahead: merged.ahead || renamed,
    };
  }
  const ahead =
    merged.ahead || isStorySnapshotNewer({ game, entries }, snapshot.game, snapshot.entries || []);
  return merged.changed
    ? { game, entries, updated: true, joined: merged.joined, ahead }
    : { game, entries, updated: false, ahead };
}
