import { describe, it, expect } from 'vitest';
import { germanGenderForms, levenshtein, normalize, transliterateUmlauts } from './lingo';
import { evaluateGuess } from './guessEvaluator';
import { buildHintLetters, buildWordMask, resolveHintArtifacts } from './hintResolver';
import { toRoundPayload } from './engine';
import type { GuessArtGameRecord, GuessArtRound } from './types';

describe('GuessArt Lingo & Normalization', () => {
  it('transliterates German umlauts correctly', () => {
    expect(transliterateUmlauts('Kätzchen')).toBe('Kaetzchen');
    expect(transliterateUmlauts('Schönheit')).toBe('Schoenheit');
    expect(transliterateUmlauts('Füße')).toBe('Fuesse');
  });

  it('normalizes string removing extra spaces, punctuation and diacritics', () => {
    expect(normalize('  Café-Bar! ')).toBe('cafe bar');
    expect(normalize('Äpfel & Birnen')).toBe('aepfel birnen');
  });

  it('generates German gender forms', () => {
    const forms = germanGenderForms('Informatiker');
    expect(forms).toContain('Informatikerin');
    expect(forms).toContain('Informatikerinnen');
  });

  it('calculates Levenshtein distance', () => {
    expect(levenshtein('kitten', 'sitting')).toBe(3);
    expect(levenshtein('hund', 'hund')).toBe(0);
    expect(levenshtein('katze', 'kaze')).toBe(1);
  });
});

describe('GuessArt Guess Evaluator', () => {
  const translations = {
    de: {
      canonical: 'Fahrrad',
      synonyms: ['Rad', 'Drahtesel', 'Bike'],
    },
    en: {
      canonical: 'Bicycle',
      synonyms: ['Bike', 'Cycle'],
    },
  };

  it('matches exact canonical word in any supported language', () => {
    expect(evaluateGuess(translations, 'Fahrrad', 'Fahrrad')).toBe(true);
    expect(evaluateGuess(translations, 'Fahrrad', 'fahrrad')).toBe(true);
    expect(evaluateGuess(translations, 'Fahrrad', 'Bicycle')).toBe(true);
  });

  it('matches synonyms and abbreviations', () => {
    expect(evaluateGuess(translations, 'Fahrrad', 'Rad')).toBe(true);
    expect(evaluateGuess(translations, 'Fahrrad', 'Drahtesel')).toBe(true);
    expect(evaluateGuess(translations, 'Fahrrad', 'Bike')).toBe(true);
  });

  it('matches fuzzy typos within threshold', () => {
    // 'fahrrad' length 7 -> 1 typo allowed
    expect(evaluateGuess(translations, 'Fahrrad', 'Farad')).toBe(false);
    expect(evaluateGuess(translations, 'Fahrrad', 'Fahrrrad')).toBe(true);
  });

  it('rejects completely wrong guesses', () => {
    expect(evaluateGuess(translations, 'Fahrrad', 'Auto')).toBe(false);
    expect(evaluateGuess(translations, 'Fahrrad', 'Hubschrauber')).toBe(false);
  });

  it('rejects scrambled anagrams / wrong letter orders such as Pizaz for Pizza', () => {
    const pizzaTrans = {
      de: { canonical: 'Pizza', synonyms: [] },
      en: { canonical: 'Pizza', synonyms: [] },
    };
    expect(evaluateGuess(pizzaTrans, 'Pizza', 'Pizza')).toBe(true);
    expect(evaluateGuess(pizzaTrans, 'Pizza', 'Pizzas')).toBe(true);
    // Transposed letters / wrong letter order
    expect(evaluateGuess(pizzaTrans, 'Pizza', 'Pizaz')).toBe(false);
    expect(evaluateGuess(pizzaTrans, 'Pizza', 'Pazzi')).toBe(false);
    expect(evaluateGuess(pizzaTrans, 'Pizza', 'Pziza')).toBe(false);

    const katzeTrans = {
      de: { canonical: 'Katze', synonyms: ['Mieze'] },
    };
    expect(evaluateGuess(katzeTrans, 'Katze', 'Kazte')).toBe(false);
    expect(evaluateGuess(katzeTrans, 'Katze', 'Kzaet')).toBe(false);
  });

  it('enforces exact matching when exactOnly option is enabled (e.g. Hint Stage 2 letter chips)', () => {
    const pizzaTrans = {
      de: { canonical: 'Pizza', synonyms: [] },
    };
    // In exactOnly mode, typos are rejected
    expect(evaluateGuess(pizzaTrans, 'Pizza', 'Piza', { exactOnly: true })).toBe(false);
    expect(evaluateGuess(pizzaTrans, 'Pizza', 'Pizaz', { exactOnly: true })).toBe(false);
    expect(evaluateGuess(pizzaTrans, 'Pizza', 'Pizza', { exactOnly: true })).toBe(true);
    expect(evaluateGuess(pizzaTrans, 'Pizza', 'Pizzas', { exactOnly: true })).toBe(true);

    const fussballTrans = {
      de: { canonical: 'Fußball', synonyms: [] },
    };
    expect(evaluateGuess(fussballTrans, 'Fußball', 'FUSSBALL', { exactOnly: true })).toBe(true);
    expect(evaluateGuess(fussballTrans, 'Fußball', 'Fußball', { exactOnly: true })).toBe(true);
    expect(evaluateGuess(fussballTrans, 'Fußball', 'fussball', { exactOnly: true })).toBe(true);
  });
});

describe('GuessArt Hint Resolver', () => {
  it('builds word mask with spaces preserved', () => {
    expect(buildWordMask('Ice Cream')).toEqual(['_', '_', '_', ' ', '_', '_', '_', '_', '_']);
    expect(buildWordMask('Hund')).toEqual(['_', '_', '_', '_']);
  });

  it('builds deterministic hint letter pool including true letters and extra distractors', () => {
    const letters = buildHintLetters('Katze');
    expect(letters).toContain('K');
    expect(letters).toContain('A');
    expect(letters).toContain('T');
    expect(letters).toContain('Z');
    expect(letters).toContain('E');
    expect(letters.length).toBeGreaterThanOrEqual(5);
  });

  it('resolves hint artifacts correctly for given translations', () => {
    const translations = {
      de: { canonical: 'Elefant', synonyms: [] },
      en: { canonical: 'Elephant', synonyms: [] },
    };
    const deArtifacts = resolveHintArtifacts(translations, 'de', 'en', 'Elefant');
    expect(deArtifacts).not.toBeNull();
    expect(deArtifacts?.length).toBe(7);
    expect(deArtifacts?.mask.length).toBe(7);
    expect(deArtifacts?.letters).toContain('E');
    expect(deArtifacts?.letters).toContain('L');
  });

  it('treats ß and ẞ as two letters (SS) in word mask, length, and hint letter pool', () => {
    // buildWordMask produces 2 slots for ß
    const mask = buildWordMask('Fußball');
    expect(mask).toHaveLength(8);
    expect(mask).toEqual(['_', '_', '_', '_', '_', '_', '_', '_']);

    const maskCapital = buildWordMask('FUẞBALL');
    expect(maskCapital).toHaveLength(8);

    // buildHintLetters produces two separate 'S' bubbles instead of one 'SS' bubble
    const letters = buildHintLetters('Fußball');
    expect(letters).not.toContain('SS');
    const sCount = letters.filter((l) => l === 'S').length;
    expect(sCount).toBeGreaterThanOrEqual(2);
    // Every entry in hint letter pool must be a single letter
    expect(letters.every((l) => l.length === 1)).toBe(true);

    // resolveHintArtifacts produces length 8 and mask of length 8
    const translations = {
      de: { canonical: 'Fußball', synonyms: ['Kicken'] },
    };
    const artifacts = resolveHintArtifacts(translations, 'de', 'de', 'Fußball');
    expect(artifacts).not.toBeNull();
    expect(artifacts?.length).toBe(8);
    expect(artifacts?.mask).toHaveLength(8);
    expect(artifacts?.letters).not.toContain('SS');
    expect(artifacts?.letters.filter((l) => l === 'S').length).toBeGreaterThanOrEqual(2);
  });
});

describe('GuessArt Game Model & Player Management', () => {
  it('supports custom game name and updating players', () => {
    const players = [
      { id: 'p1', name: 'Alice' },
      { id: 'p2', name: 'Bob' },
    ];
    const game = {
      id: 'g-1',
      name: 'Spieleabend WG',
      players,
      roundNumber: 1,
      currentPlayerIndex: 0,
    };

    expect(game.name).toBe('Spieleabend WG');
    expect(game.players).toHaveLength(2);

    // Renaming Bob to Charlie
    const updatedPlayers = game.players.map((p) => (p.id === 'p2' ? { ...p, name: 'Charlie' } : p));
    expect(updatedPlayers[1].name).toBe('Charlie');
    expect(updatedPlayers[1].id).toBe('p2');
  });
});

describe('GuessArt Catalogue Manager & Diffing', () => {
  it('calculates diff correctly when adding, modifying, and deleting items', async () => {
    const { calculateCatalogueDiff, generateLexiconTsCode } = await import('./catalogueManager');
    const { DEFAULT_CATEGORIES, DEFAULT_WORDS } = await import('./lexicon');

    // Add a new category and a new word
    const newCat = {
      id: 'cat_mythical',
      name: 'Mythical',
      translations: [
        { languageCode: 'en', name: 'Mythical' },
        { languageCode: 'de', name: 'Fabelwesen' },
      ],
    };
    const newWord = {
      id: 'w_dragon',
      categoryId: 'cat_mythical',
      word: 'Dragon',
      difficulty: 2,
      translations: {
        en: { canonical: 'Dragon', synonyms: ['Wyrm', 'Drake'] },
        de: { canonical: 'Drache', synonyms: ['Lindwurm'] },
      },
    };

    const updatedCategories = [...DEFAULT_CATEGORIES, newCat];
    const updatedWords = [...DEFAULT_WORDS, newWord];

    const diff = calculateCatalogueDiff(updatedCategories, updatedWords);
    expect(diff.addedCategories).toHaveLength(1);
    expect(diff.addedCategories[0].id).toBe('cat_mythical');
    expect(diff.addedWords).toHaveLength(1);
    expect(diff.addedWords[0].id).toBe('w_dragon');
    expect(diff.totalChanges).toBe(2);

    const tsCode = generateLexiconTsCode(updatedCategories, updatedWords);
    expect(tsCode).toContain('export const DEFAULT_CATEGORIES: CategoryItem[] =');
    expect(tsCode).toContain('cat_mythical');
    expect(tsCode).toContain('w_dragon');
  });
});

describe('GuessArt Cross-Language Round Payload Resolution', () => {
  const dummyGame: GuessArtGameRecord = {
    id: 'game_1',
    type: 'local',
    status: 'guessing',
    roundNumber: 1,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    players: [
      { id: 'p1', name: 'Player A' },
      { id: 'p2', name: 'Player B' },
    ],
    currentPlayerIndex: 0,
    options: { language: 'en', manualWordMode: false },
  };

  const dummyRoundEnglish: GuessArtRound = {
    id: 'round_1',
    gameId: 'game_1',
    roundNumber: 1,
    drawnById: 'p1',
    status: 'guessing',
    word: 'Dog',
    wordId: 'w_dog',
    wordLanguageCode: 'en',
    wordDifficulty: 1,
    translations: {
      en: { canonical: 'Dog', synonyms: ['Puppy'] },
      de: { canonical: 'Hund', synonyms: ['Welpe'] },
    },
    guesses: [],
    hintLevel: 1,
    hintRequested: true,
    hintLetters: [],
    wordMask: ['_', '_', '_'],
    wordLength: 3,
    canvasData: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    completedAt: null,
  };

  it('resolves English word to German when player language is de', () => {
    const payload = toRoundPayload(dummyRoundEnglish, dummyGame, 'de');
    expect(payload).not.toBeNull();
    expect(payload?.word).toBe('Hund');
    expect(payload?.wordLength).toBe(4);
    expect(payload?.wordMask).toEqual(['_', '_', '_', '_']);
  });

  it('preserves English word when player language is en', () => {
    const payload = toRoundPayload(dummyRoundEnglish, dummyGame, 'en');
    expect(payload).not.toBeNull();
    expect(payload?.word).toBe('Dog');
    expect(payload?.wordLength).toBe(3);
    expect(payload?.wordMask).toEqual(['_', '_', '_']);
  });

  it('enriches missing translations from DEFAULT_WORDS catalogue', () => {
    const sparseRound: GuessArtRound = {
      ...dummyRoundEnglish,
      translations: {
        en: { canonical: 'Cat', synonyms: [] },
      },
      word: 'Cat',
      wordId: 'w_cat',
    };
    const payload = toRoundPayload(sparseRound, dummyGame, 'de');
    expect(payload?.word).toBe('Katze');
    expect(payload?.wordLength).toBe(5);
  });

  it('evaluates guesses in both languages successfully', () => {
    expect(evaluateGuess(dummyRoundEnglish.translations, dummyRoundEnglish.word, 'Hund')).toBe(
      true,
    );
    expect(evaluateGuess(dummyRoundEnglish.translations, dummyRoundEnglish.word, 'Dog')).toBe(true);
    expect(evaluateGuess(dummyRoundEnglish.translations, dummyRoundEnglish.word, 'Welpe')).toBe(
      true,
    );
    expect(evaluateGuess(dummyRoundEnglish.translations, dummyRoundEnglish.word, 'Puppy')).toBe(
      true,
    );
    expect(evaluateGuess(dummyRoundEnglish.translations, dummyRoundEnglish.word, 'Katze')).toBe(
      false,
    );
  });
});

describe('typo tolerance by word length (#1175)', () => {
  it('accepts only the exact word up to 6 letters', () => {
    expect(evaluateGuess(null, 'Tisch', 'Fisch')).toBe(false);
    expect(evaluateGuess(null, 'Garten', 'Karten')).toBe(false);
    expect(evaluateGuess(null, 'Küche', 'Kuche')).toBe(false);
  });

  it('allows 1 typo at 7 to 9 letters and 2 from 10', () => {
    expect(evaluateGuess(null, 'Fenster', 'Fenstr')).toBe(true);
    expect(evaluateGuess(null, 'Fenster', 'Fenst')).toBe(false);
    // Letters are counted before umlauts are written out.
    expect(evaluateGuess(null, 'Schlüssel', 'Schlusel')).toBe(false);
    expect(evaluateGuess(null, 'Schmetterling', 'Schmeterlin')).toBe(true);
    expect(evaluateGuess(null, 'Schmetterling', 'Schmeterli')).toBe(false);
  });
});
