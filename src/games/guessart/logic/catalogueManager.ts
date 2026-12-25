import { applyEdits, editsOf, editsOfFullCopy, type CatalogueEdits } from './catalogueEdits';
import { STORE_METADATA, getByKey, putItem, updateItem } from './db';
import { DEFAULT_CATEGORIES, DEFAULT_WORDS } from './lexicon';
import { normalizeLanguageCode, shortLanguageCode } from './hintResolver';
import { resolveGitHubConfig, createGitHubPR } from '../../../lib/github';
import type {
  CatalogueDiffSummary,
  CategoryItem,
  MasterCatalogue,
  PublishCatalogueResult,
  WordItem,
} from './types';

const METADATA_KEY_MASTER_CATALOGUE = 'master_catalogue';

interface StoredCatalogue {
  key: string;
  edits?: CatalogueEdits;
  /** Full copy of older app versions; replaced by `edits` when it is read. */
  catalogue?: MasterCatalogue;
}

export interface CatalogueByCategory {
  language: string;
  categories: CategoryItem[];
  wordsByCategory: Record<string, WordItem[]>;
}

const masterOf = (entries: Pick<MasterCatalogue, 'categories' | 'words'>): MasterCatalogue => ({
  id: 'master',
  version: 1,
  updatedAt: new Date().toISOString(),
  ...entries,
});

const loadEdits = async (): Promise<CatalogueEdits | undefined> => {
  const stored = await getByKey<StoredCatalogue>(STORE_METADATA, METADATA_KEY_MASTER_CATALOGUE);
  if (!stored?.catalogue) return stored?.edits;
  // Converted while the lexicon is as close as possible to the one the copy was made from.
  const converted = await updateItem<StoredCatalogue>(
    STORE_METADATA,
    METADATA_KEY_MASTER_CATALOGUE,
    (current) =>
      current?.catalogue
        ? { key: current.key, edits: editsOfFullCopy(current.catalogue) }
        : (current ?? { key: METADATA_KEY_MASTER_CATALOGUE }),
  );
  return converted.edits;
};

/** The lexicon of this app version with this device's changes. */
export const getMasterCatalogue = async (): Promise<MasterCatalogue> => {
  const edits = await loadEdits();
  return masterOf(
    edits ? applyEdits(edits) : { categories: [...DEFAULT_CATEGORIES], words: [...DEFAULT_WORDS] },
  );
};

export const saveMasterCatalogue = async (
  categories: CategoryItem[],
  words: WordItem[],
): Promise<MasterCatalogue> => {
  await putItem<StoredCatalogue>(STORE_METADATA, {
    key: METADATA_KEY_MASTER_CATALOGUE,
    edits: editsOf({ categories, words }),
  });
  return masterOf({ categories, words });
};

export const resetMasterCatalogue = async (): Promise<MasterCatalogue> => {
  return saveMasterCatalogue([...DEFAULT_CATEGORIES], [...DEFAULT_WORDS]);
};

export const loadCatalogue = async (lang: string): Promise<CatalogueByCategory> => {
  const master = await getMasterCatalogue();
  const wordsByCategory: Record<string, WordItem[]> = {};

  master.categories.forEach((cat) => {
    wordsByCategory[String(cat.id)] = [];
  });

  master.words.forEach((word) => {
    const catId = String(word.categoryId || 'cat_objects');
    if (!wordsByCategory[catId]) {
      wordsByCategory[catId] = [];
    }
    wordsByCategory[catId].push(word);
  });

  return {
    language: normalizeLanguageCode(lang || 'en'),
    categories: master.categories,
    wordsByCategory,
  };
};

export const listCategories = async (lang: string): Promise<CategoryItem[]> => {
  const catalogue = await loadCatalogue(lang);
  return catalogue.categories || [];
};

export const listWordsForCategory = async (
  categoryId: string | number,
  lang: string,
): Promise<WordItem[]> => {
  const catalogue = await loadCatalogue(lang);
  const key = String(categoryId);
  return catalogue.wordsByCategory?.[key] || [];
};

export const getCategoryName = (category: CategoryItem, lang: string): string => {
  const language = shortLanguageCode(lang);
  const translation = category.translations?.find((t) => t.languageCode === language);
  return translation?.name || category.name || String(category.id);
};

export const getWordDisplay = (word: WordItem, lang: string): string => {
  const language = shortLanguageCode(lang);
  if (word.translations && word.translations[language]?.canonical) {
    return word.translations[language].canonical;
  }
  if (word.translations) {
    const firstTranslation = Object.values(word.translations)[0];
    if (firstTranslation?.canonical) {
      return firstTranslation.canonical;
    }
  }
  return word.word || '???';
};

export const addSynonymToWord = async (
  targetWordTextOrId: string | number,
  synonym: string,
  lang = 'de',
): Promise<{ success: boolean; message?: string; word?: WordItem }> => {
  const master = await getMasterCatalogue();
  const normalizedLang = normalizeLanguageCode(lang);
  const cleanSynonym = synonym.trim();
  if (!cleanSynonym) {
    return { success: false, message: 'Empty synonym' };
  }

  // Find target word item
  const targetLower = String(targetWordTextOrId).toLowerCase();
  const wordItem = master.words.find(
    (w) =>
      String(w.id).toLowerCase() === targetLower ||
      w.word.toLowerCase() === targetLower ||
      w.translations?.de?.canonical?.toLowerCase() === targetLower ||
      w.translations?.en?.canonical?.toLowerCase() === targetLower,
  );

  if (!wordItem) {
    return { success: false, message: 'Word not found in catalogue' };
  }

  const translations = wordItem.translations || {};
  const currentLangTranslation = translations[normalizedLang] || {
    canonical: wordItem.word,
    synonyms: [],
  };

  const existingSynonyms = currentLangTranslation.synonyms || [];
  if (
    existingSynonyms.some((s) => s.toLowerCase() === cleanSynonym.toLowerCase()) ||
    currentLangTranslation.canonical.toLowerCase() === cleanSynonym.toLowerCase()
  ) {
    return { success: true, message: 'Synonym already exists', word: wordItem };
  }

  const updatedSynonyms = [...existingSynonyms, cleanSynonym];
  const updatedWord: WordItem = {
    ...wordItem,
    translations: {
      ...translations,
      [normalizedLang]: {
        ...currentLangTranslation,
        synonyms: updatedSynonyms,
      },
    },
  };

  const updatedWords = master.words.map((w) => (w.id === wordItem.id ? updatedWord : w));
  await saveMasterCatalogue(master.categories, updatedWords);

  return { success: true, word: updatedWord };
};

/**
 * Calculates a structured difference summary between the provided categories/words and the default lexicon.
 */
export const calculateCatalogueDiff = (
  categories: CategoryItem[],
  words: WordItem[],
): CatalogueDiffSummary => {
  const defaultCategoryMap = new Map(DEFAULT_CATEGORIES.map((c) => [String(c.id), c]));
  const defaultWordMap = new Map(DEFAULT_WORDS.map((w) => [String(w.id), w]));

  const addedCategories: CategoryItem[] = [];
  const modifiedCategories: CategoryItem[] = [];
  const deletedCategories: CategoryItem[] = [];

  const addedWords: WordItem[] = [];
  const modifiedWords: WordItem[] = [];
  const deletedWords: WordItem[] = [];

  const currentCategoryMap = new Map(categories.map((c) => [String(c.id), c]));
  const currentWordMap = new Map(words.map((w) => [String(w.id), w]));

  // Check categories
  for (const cat of categories) {
    const catKey = String(cat.id);
    if (!defaultCategoryMap.has(catKey)) {
      addedCategories.push(cat);
    } else {
      const original = defaultCategoryMap.get(catKey)!;
      if (JSON.stringify(original) !== JSON.stringify(cat)) {
        modifiedCategories.push(cat);
      }
    }
  }

  for (const defaultCat of DEFAULT_CATEGORIES) {
    if (!currentCategoryMap.has(String(defaultCat.id))) {
      deletedCategories.push(defaultCat);
    }
  }

  // Check words
  for (const word of words) {
    const wordKey = String(word.id);
    if (!defaultWordMap.has(wordKey)) {
      addedWords.push(word);
    } else {
      const original = defaultWordMap.get(wordKey)!;
      if (JSON.stringify(original) !== JSON.stringify(word)) {
        modifiedWords.push(word);
      }
    }
  }

  for (const defaultWord of DEFAULT_WORDS) {
    if (!currentWordMap.has(String(defaultWord.id))) {
      deletedWords.push(defaultWord);
    }
  }

  const totalChanges =
    addedCategories.length +
    modifiedCategories.length +
    deletedCategories.length +
    addedWords.length +
    modifiedWords.length +
    deletedWords.length;

  return {
    addedCategories,
    modifiedCategories,
    deletedCategories,
    addedWords,
    modifiedWords,
    deletedWords,
    totalChanges,
  };
};

/**
 * Generates formatted TypeScript source code for lexicon.ts.
 */
export const generateLexiconTsCode = (categories: CategoryItem[], words: WordItem[]): string => {
  const categoriesJson = JSON.stringify(categories, null, 2);
  const wordsJson = JSON.stringify(words, null, 2);

  return `import type { CategoryItem, WordItem } from './types';

export const DEFAULT_CATEGORIES: CategoryItem[] = ${categoriesJson};

export const DEFAULT_WORDS: WordItem[] = ${wordsJson};
`;
};

/**
 * Publishes the catalogue changes to GitHub via direct GitHub API (PAT required).
 */
export const publishCatalogueToGit = async (options: {
  categories: CategoryItem[];
  words: WordItem[];
  userNote?: string;
  prTitle?: string;
  baseUrl?: string;
  token?: string;
}): Promise<PublishCatalogueResult> => {
  const diff = calculateCatalogueDiff(options.categories, options.words);
  const tsContent = generateLexiconTsCode(options.categories, options.words);

  let summaryMarkdown = `## GuessArt Lexicon Update\n\n`;
  if (options.userNote?.trim()) {
    summaryMarkdown += `**Note from Contributor:**\n> ${options.userNote.trim()}\n\n`;
  }

  summaryMarkdown += `### Summary of Changes:\n`;
  summaryMarkdown += `- **Categories:** ${diff.addedCategories.length} added, ${diff.modifiedCategories.length} modified, ${diff.deletedCategories.length} deleted\n`;
  summaryMarkdown += `- **Words:** ${diff.addedWords.length} added, ${diff.modifiedWords.length} modified, ${diff.deletedWords.length} deleted\n\n`;

  if (diff.addedCategories.length > 0) {
    summaryMarkdown += `#### Added Categories:\n`;
    diff.addedCategories.forEach((c) => {
      const de = c.translations?.find((t) => t.languageCode === 'de')?.name || '';
      const en = c.translations?.find((t) => t.languageCode === 'en')?.name || '';
      summaryMarkdown += `- \`${c.id}\`: ${en} (DE: ${de})\n`;
    });
    summaryMarkdown += `\n`;
  }

  if (diff.addedWords.length > 0) {
    summaryMarkdown += `#### Added Words:\n`;
    diff.addedWords.forEach((w) => {
      const deCanonical = w.translations?.de?.canonical || '';
      const enCanonical = w.translations?.en?.canonical || '';
      summaryMarkdown += `- **${enCanonical || w.word}** (DE: ${deCanonical}, Category: \`${w.categoryId}\`, Difficulty: ${w.difficulty || 2})\n`;
    });
    summaryMarkdown += `\n`;
  }

  if (diff.modifiedWords.length > 0) {
    summaryMarkdown += `#### Modified Words (${diff.modifiedWords.length}):\n`;
    diff.modifiedWords.slice(0, 20).forEach((w) => {
      summaryMarkdown += `- \`${w.id}\`: ${w.word}\n`;
    });
    if (diff.modifiedWords.length > 20) {
      summaryMarkdown += `- ...and ${diff.modifiedWords.length - 20} more\n`;
    }
    summaryMarkdown += `\n`;
  }

  const prTitle = options.prTitle || '[GuessArt] Update Word & Category Catalogue';
  const prBody =
    summaryMarkdown +
    '\n---\n*Created automatically via LocalGameGalaxy In-Game Catalogue Editor.*';

  // Direct GitHub API with local PAT
  const { config: ghConfig, source } = resolveGitHubConfig();

  if (source !== 'local' || !ghConfig) {
    throw new Error('GitHub Personal Access Token (PAT) is required to publish catalogue.');
  }

  const result = await createGitHubPR(ghConfig, {
    filePath: 'src/games/guessart/logic/lexicon.ts',
    fileContent: tsContent,
    branchPrefix: 'guessart/catalogue-update',
    commitMessage: 'feat(guessart): update word and category catalogue',
    prTitle,
    prBody,
  });

  if (result.success && result.prUrl && result.prNumber !== undefined && result.branch) {
    return {
      success: true,
      prUrl: result.prUrl,
      prNumber: result.prNumber,
      branch: result.branch,
      updated: result.updated,
    };
  }

  throw new Error(result.error || 'Failed to publish catalogue via GitHub API');
};
