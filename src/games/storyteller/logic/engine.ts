import {
  appendEntry,
  createStoryGame,
  fetchEntriesForGame,
  getStoryGame,
  listStoryGames,
  replaceStoryGame,
  updateStoryGame,
  upsertEntry,
} from './repository';
import { getRandomWords } from './storyLexicon';
import { evaluateRouletteWords } from './modifiers';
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

  async getGameSnapshot(gameId: string): Promise<StoryGameSnapshot> {
    const game = await getStoryGame(gameId);
    if (!game) {
      throw new Error(`Story game ${gameId} not found`);
    }
    const entries = await fetchEntriesForGame(gameId);
    return { game, entries };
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

    await appendEntry(gameId, {
      gameId,
      turnNumber: game.turnNumber,
      authorId: activePlayer.id,
      authorName: activePlayer.name,
      text: rawText,
      wordCount,
      submittedAt: new Date().toISOString(),
      requiredWords: game.currentRequiredWords,
      timeSpentSeconds: payload.timeSpentSeconds,
    });

    const nextPlayerIndex = (game.currentPlayerIndex + 1) % game.players.length;
    const nextTurnNumber = game.turnNumber + 1;

    // Pick new roulette words for the next turn if modifier is enabled
    const nextRequiredWords = game.options.modifiers.wordRoulette.enabled
      ? getRandomWords(
          game.options.language,
          game.options.modifiers.wordRoulette.wordsPerTurn,
          game.currentRequiredWords,
        )
      : undefined;

    const updatedGame = await updateStoryGame(gameId, (current) => ({
      ...current,
      turnNumber: nextTurnNumber,
      currentPlayerIndex: nextPlayerIndex,
      currentRequiredWords: nextRequiredWords,
      statistics: {
        totalWords: (current.statistics?.totalWords || 0) + wordCount,
        totalTurns: (current.statistics?.totalTurns || 0) + 1,
      },
    }));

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

async function importInTurn(snapshot: StoryGameSnapshot): Promise<StoryImportResult> {
  const { id } = snapshot.game;
  const existingEntries = await fetchEntriesForGame(id);

  // Compared and merged with the story as stored at the write: a player may be renamed or
  // invited here at this moment.
  let isNewer!: boolean;
  let renamed = false;
  let merged!: ReturnType<typeof mergeSnapshotPlayers<StoryPlayer>>;
  const game = await replaceStoryGame(id, (current) => {
    if (!current) {
      isNewer = true;
      merged = { players: snapshot.game.players, changed: true, joined: [], ahead: false };
      return snapshot.game;
    }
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
    merged.ahead || isStorySnapshotNewer({ game, entries }, snapshot.game, snapshot.entries || []);
  return merged.changed
    ? { game, entries, updated: true, joined: merged.joined, ahead }
    : { game, entries, updated: false, ahead };
}
