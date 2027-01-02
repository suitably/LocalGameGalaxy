/**
 * The text comparison of every song search [ID: LIB-SEARCH-TEXT]. The companion server has its own
 * copy (`server/src/utils/searchText.ts`, a separate package): change both together.
 */

/** Lower-case letters that NFKD does not split into a base letter and an accent (#2483). */
const UNSPLIT_LETTERS: Record<string, string> = {
  ß: 'ss',
  ø: 'o',
  æ: 'ae',
  œ: 'oe',
  ł: 'l',
  đ: 'd',
};

/** ss for ß, o for ø and so on, in a lower-case text. */
export const replaceUnsplitLetters = (text: string): string =>
  text.replace(/[ßøæœłđ]/g, (letter) => UNSPLIT_LETTERS[letter]);

/** Lower case, without accents, and ss for ß, o for ø and so on; signs and spaces stay. */
export function foldLetters(text: string): string {
  return replaceUnsplitLetters(
    text
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase(),
  );
}

/** Case, accents, letters like ß and ø, punctuation and extra spaces make no difference. */
export function normaliseSearchText(text: string): string {
  return foldLetters(text)
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

/**
 * Tells whether a text has every word of the query, in any order; an empty query matches all.
 * A query of signs only (the band "!!!") has no words and is looked up as typed.
 */
export function queryMatcher(query: string): (text: string) => boolean {
  const words = normaliseSearchText(query).split(' ').filter(Boolean);
  if (words.length === 0) {
    const signs = query.trim();
    return (text) => text.includes(signs);
  }
  return (text) => {
    const haystack = normaliseSearchText(text);
    return words.every((w) => haystack.includes(w));
  };
}
