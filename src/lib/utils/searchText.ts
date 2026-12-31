/**
 * The text comparison of every song search [ID: LIB-SEARCH-TEXT]. The companion server has its own
 * copy (`server/src/utils/searchText.ts`, a separate package): change both together.
 */

/** Case, accents, punctuation and extra spaces do not make two texts different. */
export function normaliseSearchText(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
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
