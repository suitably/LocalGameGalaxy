/**
 * The player's changes to the word catalogue, without the default lexicon
 * [ID: LOGIC-GUESSART-CATALOGUE-EDITS]
 *
 * Only the changes are stored, so words, synonyms and categories of a newer app version show
 * up next to them (#1793).
 */
import { DEFAULT_CATEGORIES, DEFAULT_WORDS } from './lexicon';
import type { CategoryItem, WordItem } from './types';

interface Entries {
  categories: CategoryItem[];
  words: WordItem[];
}

export interface CatalogueEdits extends Entries {
  // `categories` and `words` hold what the player added or changed, each as a whole entry.
  deletedCategoryIds: string[];
  deletedWordIds: string[];
}

const DEFAULTS: Entries = { categories: DEFAULT_CATEGORIES, words: DEFAULT_WORDS };

/**
 * Default ids of the time when the full catalogue was stored. A default missing in such a copy
 * was deleted by the player only if it is listed here; any other id is newer. Never extend it.
 */
const FULL_COPY_IDS = new Set(
  `
  cat_animals cat_food cat_objects cat_activities cat_nature cat_professions w_dog w_cat
  w_elephant w_giraffe w_penguin w_kangaroo w_chameleon w_pizza w_icecream w_burger
  w_sushi w_coffee w_banana w_umbrella w_bicycle w_guitar w_clock w_telescope w_soccer
  w_swimming w_skiing w_dancing w_volcano w_rainbow w_rocket w_waterfall w_doctor
  w_astronaut w_firefighter w_chef
  `
    .trim()
    .split(/\s+/),
);

const idOf = (entry: { id: string | number }): string => String(entry.id);
const byId = <T extends { id: string | number }>(entries: T[]) =>
  new Map(entries.map((entry) => [idOf(entry), entry]));

function changedEntries<T extends { id: string | number }>(entries: T[], defaults: T[]): T[] {
  const known = byId(defaults);
  return entries.filter((e) => JSON.stringify(known.get(idOf(e))) !== JSON.stringify(e));
}

function deletedIds<T extends { id: string | number }>(entries: T[], defaults: T[]): string[] {
  const present = byId(entries);
  return defaults.map(idOf).filter((id) => !present.has(id));
}

/** What the player changed compared with the lexicon of this app version. */
export function editsOf(current: Entries, defaults: Entries = DEFAULTS): CatalogueEdits {
  return {
    categories: changedEntries(current.categories, defaults.categories),
    words: changedEntries(current.words, defaults.words),
    deletedCategoryIds: deletedIds(current.categories, defaults.categories),
    deletedWordIds: deletedIds(current.words, defaults.words),
  };
}

/** The changes in a full copy stored by an older app version. */
export function editsOfFullCopy(copy: Entries, defaults: Entries = DEFAULTS): CatalogueEdits {
  const edits = editsOf(copy, defaults);
  const existedThen = (id: string) => FULL_COPY_IDS.has(id);
  return {
    ...edits,
    deletedCategoryIds: edits.deletedCategoryIds.filter(existedThen),
    deletedWordIds: edits.deletedWordIds.filter(existedThen),
  };
}

function merge<T extends { id: string | number }>(defaults: T[], edited: T[], deleted: string[]) {
  const own = byId(edited);
  const gone = new Set(deleted);
  const kept = defaults.filter((e) => own.has(idOf(e)) || !gone.has(idOf(e)));
  const known = byId(defaults);
  return [...kept.map((e) => own.get(idOf(e)) ?? e), ...edited.filter((e) => !known.has(idOf(e)))];
}

/** The lexicon of this app version with the player's changes. */
export function applyEdits(edits: CatalogueEdits, defaults: Entries = DEFAULTS): Entries {
  // Deleting a category deletes its words, also those a later version adds to it.
  const goneCategories = new Set(edits.deletedCategoryIds);
  const words = defaults.words.filter((w) => !goneCategories.has(String(w.categoryId)));
  return {
    categories: merge(defaults.categories, edits.categories, edits.deletedCategoryIds),
    words: merge(words, edits.words, edits.deletedWordIds),
  };
}
