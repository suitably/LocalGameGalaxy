import { getGuesserName, getTurnPlayers } from './turnUtils';
import {
  buildWordMask,
  normalizeLanguageCode,
  resolveHintArtifacts,
  resolveWordForLanguage,
  shortLanguageCode,
} from './hintResolver';
import { DEFAULT_WORDS } from './lexicon';
import {
  buildRound,
  createLocalGame,
  deleteLocalGame,
  fetchRoundsForGame,
  getLocalGame,
  getRoundByNumber,
  listLocalGames,
  updateLocalGame,
  upsertRound,
  createInitialRound,
} from './repository';
import type {
  GameSnapshot,
  PlayerIdentity,
  GuessArtGameRecord,
  GuessArtRound,
  HintResult,
  SelectWordPayload,
} from './types';
import {
  advanceAfterCorrectGuess,
  applyGuess,
  applyHint,
  applyWordSelection,
  createEmptyRound,
} from './transitions';
import { writeGameWithRounds } from './gameTransactions';
import { TurnError } from './turnError';
import { loadPreviousRound, storePreviousRound } from './previousRound';
import { KeyedQueue } from '../../../lib/keyedQueue';
import { isGameBaseSnapshotNewer } from '../../../lib/utils/turnAssignment';
import {
  applyPlayerChange,
  mergeSnapshotPlayers,
  type PlayerChange,
  unsentNames,
} from '../../../modules/player-management';

const DEFAULT_SCENE = JSON.stringify({ elements: [], appState: {}, files: {} });

export const toRoundPayload = (
  round: GuessArtRound | null,
  game: GuessArtGameRecord,
  language?: string,
): GuessArtRound | null => {
  if (!round) {
    return null;
  }
  const normalizedLanguage = normalizeLanguageCode(language || game.options?.language || 'en');
  const shortLang = shortLanguageCode(normalizedLanguage);
  let resolvedTranslations = { ...(round.translations || {}) };

  // If translation for requested language is missing, enrich from DEFAULT_WORDS
  if (round.word && !resolvedTranslations[shortLang] && !resolvedTranslations[normalizedLanguage]) {
    const wordId = round.wordId ? String(round.wordId) : null;
    const match = DEFAULT_WORDS.find(
      (w) =>
        (wordId && String(w.id) === wordId) ||
        w.word.toLowerCase() === round.word.toLowerCase() ||
        Object.values(w.translations || {}).some(
          (t) => t.canonical.toLowerCase() === round.word.toLowerCase(),
        ),
    );
    if (match?.translations) {
      resolvedTranslations = { ...match.translations, ...resolvedTranslations };
    }
  }

  const resolved = resolveWordForLanguage(
    resolvedTranslations,
    normalizedLanguage,
    round.wordLanguageCode,
    round.word,
  );
  const artifacts = resolveHintArtifacts(
    resolvedTranslations,
    normalizedLanguage,
    round.wordLanguageCode,
    round.word,
  );

  const { drawer, guesser } = getTurnPlayers(game, round);
  const isDrawerCurrentPlayer = game.status !== 'guessing';

  return {
    ...round,
    word: resolved.word || round.word,
    translations: resolvedTranslations,
    drawnById: round.drawnById || drawer?.id || '',
    drawnByName: drawer?.name || round.drawnByName || '',
    guesserId: round.guesserId || guesser?.id || '',
    guesserName: getGuesserName(game.players, round),
    drawerIsCurrentPlayer: isDrawerCurrentPlayer,
    canvasData: round.canvasData || DEFAULT_SCENE,
    // The first hint shows the structure only; the letters belong to the second one.
    hintLetters: (round.hintLevel ?? 0) >= 2 ? artifacts?.letters || round.hintLetters || [] : [],
    wordMask: artifacts?.mask || (round.word ? buildWordMask(round.word) : []),
    wordLength: artifacts?.length || (round.word ? buildWordMask(round.word).length : 0),
  };
};

/** What this device shows and sends: the round for `language`, plus the finished one before it. */
const toSnapshot = async (
  game: GuessArtGameRecord,
  round: GuessArtRound | null,
  language?: string,
): Promise<GameSnapshot> => ({
  game,
  round: toRoundPayload(round, game, language),
  previousRound: await loadPreviousRound(game),
});

const nextPlayerIndex = (game: GuessArtGameRecord): number =>
  (game.currentPlayerIndex + 1) % game.players.length;

export const isSnapshotNewer = (
  snapshot: GameSnapshot,
  existingGame: GuessArtGameRecord,
  existingRound: GuessArtRound | null,
): boolean => {
  if (snapshot.game.roundNumber > existingGame.roundNumber) return true;
  if (snapshot.game.roundNumber < existingGame.roundNumber) return false;

  const statusRank: Record<string, number> = {
    selecting: 0,
    drawing: 1,
    guessing: 2,
    completed: 3,
  };
  const snapRank = statusRank[snapshot.round?.status || snapshot.game.status] ?? 0;
  const existRank = statusRank[existingRound?.status || existingGame.status] ?? 0;

  if (snapRank > existRank) return true;
  if (snapRank < existRank) return false;

  const snapGuesses = snapshot.round?.guesses?.length || 0;
  const existGuesses = existingRound?.guesses?.length || 0;
  if (snapGuesses > existGuesses) return true;
  if (snapGuesses < existGuesses) return false;

  const isCanvasEmpty = (canvas: string | null | undefined): boolean => {
    if (!canvas) return true;
    try {
      const parsed = JSON.parse(canvas);
      return !parsed.elements || parsed.elements.length === 0;
    } catch {
      return canvas === DEFAULT_SCENE;
    }
  };

  const snapHasCanvas = !isCanvasEmpty(snapshot.round?.canvasData);
  const existHasCanvas = !isCanvasEmpty(existingRound?.canvasData);

  if (snapHasCanvas && !existHasCanvas) {
    return true;
  }

  if (
    snapshot.round?.canvasData &&
    existingRound?.canvasData &&
    snapshot.round.canvasData !== existingRound.canvasData
  ) {
    return true;
  }

  if (snapshot.round?.word && !existingRound?.word) {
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

interface ImportResult {
  game: GuessArtGameRecord;
  round: GuessArtRound | null;
  updated: boolean;
  /** Players another device took a seat for with this snapshot (for a "joined" notice). */
  joined?: PlayerIdentity[];
  /** The stored game knows more than the snapshot: the others need it. */
  ahead?: boolean;
}

/** Imports of one game, one after the other: each compares with what the one before stored (#1490). */
const imports = new KeyedQueue();

export const LocalGameEngine = {
  async createGame(payload: {
    name?: string;
    players: (string | { name: string; isRemote?: boolean })[];
    language?: string;
    manualWordMode?: boolean;
    ownerId?: string | null;
  }): Promise<GuessArtGameRecord> {
    const record = await createLocalGame(payload);
    return record;
  },

  /** Renames the game or changes players; both are applied to the game as it is stored now. */
  async updateGameDetails(
    gameId: string,
    payload: { name?: string; players?: PlayerChange<PlayerIdentity> },
    language?: string,
  ): Promise<GameSnapshot> {
    const game = await getLocalGame(gameId);
    if (!game) {
      throw new TurnError('game_gone', 'Local game not found');
    }

    const updatedGame = await updateLocalGame(gameId, (current) => {
      const name = payload.name !== undefined ? payload.name.trim() || undefined : current.name;
      const players = applyPlayerChange(current.players, payload.players ?? []);
      if (name === current.name && players === current.players) return current;
      const changed = { ...current, name, players };
      unsentNames.note(current, changed);
      return changed;
    });

    const round = await getRoundByNumber(gameId, updatedGame.roundNumber);
    return toSnapshot(updatedGame, round, language);
  },

  async getGameSnapshot(gameId: string, language?: string): Promise<GameSnapshot> {
    const game = await getLocalGame(gameId);
    if (!game) {
      throw new TurnError('game_gone', 'Local game not found');
    }
    const round = await getRoundByNumber(gameId, game.roundNumber);
    return toSnapshot(game, round, language);
  },

  async importSnapshot(snapshot: GameSnapshot, language?: string): Promise<ImportResult> {
    if (!snapshot || !snapshot.game) {
      throw new Error('Invalid game snapshot');
    }
    return imports.run(snapshot.game.id, () => importInTurn(snapshot, language));
  },

  async listGames(): Promise<GuessArtGameRecord[]> {
    return listLocalGames();
  },

  async selectWord(
    gameId: string,
    payload: SelectWordPayload,
    language?: string,
  ): Promise<GameSnapshot> {
    const game = await getLocalGame(gameId);
    if (!game) {
      throw new TurnError('game_gone', 'Local game not found');
    }
    const round = await getRoundByNumber(gameId, game.roundNumber);
    if (!round) {
      throw new Error('Active round missing');
    }
    const normalizedLanguage = shortLanguageCode(
      payload.languageCode || language || game.options.language,
    );
    const updatedRound = await upsertRound(
      applyWordSelection(game, round, payload, normalizedLanguage, DEFAULT_WORDS),
    );

    const updatedGame = await updateLocalGame(gameId, {
      status: 'drawing',
    });

    return toSnapshot(updatedGame, updatedRound, language);
  },

  async submitDrawing(
    gameId: string,
    canvasData: string,
    language?: string,
  ): Promise<GameSnapshot> {
    const game = await getLocalGame(gameId);
    if (!game) {
      throw new TurnError('game_gone', 'Local game not found');
    }
    if (game.status !== 'drawing') {
      throw new TurnError('turn_over', 'Drawing submission only allowed during drawing phase');
    }
    const round = await getRoundByNumber(gameId, game.roundNumber);
    if (!round) {
      throw new Error('Active round missing');
    }

    const updatedRound = await upsertRound({
      ...round,
      status: 'guessing',
      // "Play here" covers guessing, picking and drawing; the next guesser has their own turn.
      temporaryClaim: undefined,
      canvasData,
    });

    const updatedGame = await updateLocalGame(gameId, (current) => ({
      ...current,
      status: 'guessing',
      currentPlayerIndex: nextPlayerIndex(current),
    }));

    return toSnapshot(updatedGame, updatedRound, language);
  },

  async submitGuess(
    gameId: string,
    guess: string,
    language?: string,
    isTemporaryClaim?: boolean,
  ): Promise<GameSnapshot & { correct: boolean }> {
    const game = await getLocalGame(gameId);
    if (!game) {
      throw new TurnError('game_gone', 'Local game not found');
    }
    const round = await getRoundByNumber(gameId, game.roundNumber);
    if (!round) {
      throw new Error('Active round missing');
    }

    // Phase guard and rule live in applyGuess; this method only loads and persists.
    const { correct, round: guessedRound } = applyGuess(game, round, guess, new Date());

    if (correct) {
      const temporaryClaim = isTemporaryClaim ?? Boolean(round.temporaryClaim);
      const updatedGame = await writeGameWithRounds(gameId, (current) => {
        if (!current) throw new TurnError('game_gone', 'Game not found');
        const next = { ...advanceAfterCorrectGuess(current), updatedAt: new Date().toISOString() };
        const nextRound = buildRound(gameId, createEmptyRound(next, temporaryClaim));
        return { game: next, rounds: [guessedRound, nextRound] };
      });
      const nextRound = await getRoundByNumber(gameId, updatedGame.roundNumber);
      return { correct: true, ...(await toSnapshot(updatedGame, nextRound, language)) };
    }

    const updatedRound = await upsertRound(guessedRound);
    return { correct: false, ...(await toSnapshot(game, updatedRound, language)) };
  },

  async requestHint(
    gameId: string,
    language?: string,
  ): Promise<GameSnapshot & { hint?: HintResult; exhausted?: boolean }> {
    const game = await getLocalGame(gameId);
    if (!game) {
      throw new TurnError('game_gone', 'Local game not found');
    }

    const round = await getRoundByNumber(gameId, game.roundNumber);
    if (!round) {
      throw new Error('Active round missing');
    }

    const result = applyHint(game, round, language);
    if (result.exhausted) {
      return { ...(await toSnapshot(game, round, language)), exhausted: true };
    }
    const updatedRound = await upsertRound(result.round);
    return { ...(await toSnapshot(game, updatedRound, language)), hint: result.hint };
  },

  async deleteGame(gameId: string): Promise<boolean> {
    await deleteLocalGame(gameId);
    return true;
  },

  async listRounds(gameId: string, language?: string): Promise<GuessArtRound[]> {
    const game = await getLocalGame(gameId);
    const rounds = await fetchRoundsForGame(gameId);
    if (!game) {
      return rounds;
    }
    // Without the empty scene of `toRoundPayload`: the history says when it has no drawing.
    return rounds.map((r) => ({
      ...(toRoundPayload(r, game, language) || r),
      canvasData: r.canvasData,
    }));
  },
};

async function importInTurn(snapshot: GameSnapshot, language?: string): Promise<ImportResult> {
  const { id } = snapshot.game;
  const existing = await getLocalGame(id);
  const existingRound = existing && (await getRoundByNumber(id, existing.roundNumber));
  // Compared and merged with the game as stored at the write: a player may be renamed or
  // invited here at this moment.
  let isNewer!: boolean;
  let renamed = false;
  let merged!: ReturnType<typeof mergeSnapshotPlayers<PlayerIdentity>>;
  const game = await writeGameWithRounds(id, (current) => {
    if (!current) {
      isNewer = true;
      merged = { players: snapshot.game.players, changed: true, joined: [], ahead: false };
      const round =
        snapshot.round ?? createInitialRound(id, snapshot.game.players[0]?.id || 'player1');
      return { game: snapshot.game, rounds: [round] };
    }
    isNewer = isSnapshotNewer(snapshot, current, existingRound);
    // Game and round come from a newer snapshot; each player's seat from whichever side changed it last.
    merged = mergeSnapshotPlayers(current.players, snapshot.game.players || [], isNewer);
    if (isNewer) {
      const incoming = { ...snapshot.game, players: merged.players };
      const named = unsentNames.applyTo(incoming);
      renamed = named !== incoming;
      return { game: named, rounds: snapshot.round ? [snapshot.round] : [] };
    }
    // An older snapshot may still carry a newer seat (a player joined or was invited).
    const updated = merged.changed
      ? { ...current, players: merged.players, updatedAt: new Date().toISOString() }
      : current;
    return { game: updated, rounds: [] };
  });
  if (isNewer) {
    await storePreviousRound(snapshot);
    const loaded = await LocalGameEngine.getGameSnapshot(game.id, language);
    return {
      game: loaded.game,
      round: loaded.round,
      updated: true,
      joined: merged.joined,
      ahead: merged.ahead || renamed,
    };
  }
  // Also from a state known otherwise: this phone may have got it from an older app version.
  await storePreviousRound(snapshot);
  const round = toRoundPayload(existingRound, game, language);
  const ahead =
    merged.ahead || isSnapshotNewer({ game, round: existingRound }, snapshot.game, snapshot.round);
  return merged.changed
    ? { game, round, updated: true, joined: merged.joined, ahead }
    : { game, round, updated: false, ahead };
}
