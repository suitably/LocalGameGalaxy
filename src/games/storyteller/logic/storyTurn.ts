import { getRandomWords } from './storyLexicon';
import type { StoryEntry, StoryGameRecord } from '../types';

/** The story after a turn of `wordCount` words: the next writer, new roulette words, statistics. */
export const nextTurn = (game: StoryGameRecord, wordCount: number): StoryGameRecord => {
  const { language, modifiers } = game.options;
  return {
    ...game,
    turnNumber: game.turnNumber + 1,
    currentPlayerIndex: (game.currentPlayerIndex + 1) % game.players.length,
    currentRequiredWords: modifiers.wordRoulette.enabled
      ? getRandomWords(language, modifiers.wordRoulette.wordsPerTurn, game.currentRequiredWords)
      : undefined,
    statistics: {
      totalWords: (game.statistics?.totalWords || 0) + wordCount,
      totalTurns: (game.statistics?.totalTurns || 0) + 1,
    },
  };
};

/**
 * Older versions stored a turn and moved the story on in two steps. Interrupted between them, the
 * text of the current turn is already there and nobody can hand it in again (#1757): such a story
 * goes on after the stored text. Returns `game` itself when there is nothing to repair.
 */
export const pastStoredTurn = (
  game: StoryGameRecord,
  entries: StoryEntry[] = [],
): StoryGameRecord => {
  if (game.status !== 'writing' || !game.players?.length) return game;
  const stored = entries.find((entry) => entry.turnNumber === game.turnNumber);
  return stored ? nextTurn(game, stored.wordCount) : game;
};
