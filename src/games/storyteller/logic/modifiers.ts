import type {
  BlindModeSettings,
  StoryContextView,
  StoryEntry,
  StoryGameRecord,
  StoryModifierSettings,
  WordRouletteWordCheck,
} from '../types';

export const DEFAULT_MODIFIER_SETTINGS: StoryModifierSettings = {
  blindMode: {
    enabled: false,
    visibleWordCount: 10,
  },
  timeAttack: {
    enabled: false,
    timeLimitSeconds: 45,
  },
  wordRoulette: {
    enabled: false,
    wordsPerTurn: 3,
  },
};

/**
 * Extracts visible preceding context based on Blind Mode settings.
 */
export const extractPrecedingContext = (
  entries: StoryEntry[],
  settings: BlindModeSettings,
): StoryContextView => {
  if (entries.length === 0) {
    return {
      isBlind: settings.enabled,
      text: '',
      fullHistoryAvailable: !settings.enabled,
    };
  }

  const lastEntry = entries[entries.length - 1];

  if (!settings.enabled) {
    const fullText = entries.map((e) => e.text).join('\n\n');
    return {
      isBlind: false,
      text: fullText,
      precedingAuthorName: lastEntry.authorName,
      precedingTurnNumber: lastEntry.turnNumber,
      fullHistoryAvailable: true,
    };
  }

  const cleanLastText = lastEntry.text.trim();
  const words = cleanLastText.split(/\s+/).filter(Boolean);
  const wordLimit = Math.max(1, settings.visibleWordCount || 10);

  let snippet = '';
  if (words.length <= wordLimit) {
    snippet = cleanLastText;
  } else {
    snippet = '... ' + words.slice(-wordLimit).join(' ');
  }

  return {
    isBlind: true,
    text: snippet,
    precedingAuthorName: lastEntry.authorName,
    precedingTurnNumber: lastEntry.turnNumber,
    fullHistoryAvailable: false,
  };
};

/** Blind mode keeps the story so far from everyone until it is finished. */
export const isStorySoFarHidden = (game: Pick<StoryGameRecord, 'status' | 'options'>): boolean =>
  game.status === 'writing' && game.options.modifiers.blindMode.enabled;

/** A compound part counts only if it is long enough and follows a real first part. */
const MIN_COMPOUND_PART = 5;
const MIN_COMPOUND_PREFIX = 3;

const countLetters = (value: string): number => value.match(/\p{L}/gu)?.length ?? 0;

/** True if `target` starts a word in `text`, or is a later part of a compound. */
const occursAsWordPart = (text: string, target: string): boolean => {
  if (!target) return false;
  const longEnough = countLetters(target) >= MIN_COMPOUND_PART;
  for (let i = text.indexOf(target); i !== -1; i = text.indexOf(target, i + 1)) {
    // Unicode classes: `\b` is ASCII only and would split words at umlauts.
    const before = text.slice(0, i).match(/[\p{L}\p{N}]*$/u)?.[0] ?? '';
    if (!before || (longEnough && countLetters(before) >= MIN_COMPOUND_PREFIX)) return true;
  }
  return false;
};

/**
 * Checks if a specific word (or an inflection / compound of it) exists within the input text.
 * Robust to hyphens and spaces; accidental hits inside a word ("ring" in "string") do not count.
 */
export const checkWordInText = (text: string, targetWord: string): boolean => {
  if (!text || !targetWord) return false;

  const lowerText = text.normalize('NFC').toLowerCase();
  const lowerTarget = targetWord.normalize('NFC').toLowerCase().trim();

  // Hyphens and runs of spaces count as one space ("rubber-duck" / "rubber duck")
  const spaced = (value: string) => value.replace(/[\s_-]+/g, ' ');
  // Hyphens dropped ("U-Boot" / "uboot")
  const joined = (value: string) => value.replace(/[-_]/g, '');

  return (
    occursAsWordPart(spaced(lowerText), spaced(lowerTarget)) ||
    occursAsWordPart(joined(lowerText), joined(lowerTarget))
  );
};

/**
 * Evaluates all required words against the current text.
 */
export const evaluateRouletteWords = (
  text: string,
  requiredWords: string[] = [],
): WordRouletteWordCheck[] => {
  return requiredWords.map((word) => ({
    word,
    matched: checkWordInText(text, word),
  }));
};
