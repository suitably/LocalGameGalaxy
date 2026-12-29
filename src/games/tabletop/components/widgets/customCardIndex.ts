/**
 * Corner index of a card with its own text [ID: LOGIC-TABLETOP-CUSTOM-CARD-INDEX]
 *
 * In a fanned hand only the left strip of a covered card shows (#2255). The index repeats the
 * start of the first and of the last word there, because decks often differ only in the last one
 * ("Draw 2", "Draw 4"), stacked like the rank and suit of a playing card.
 */

/** Characters of a word that fit the strip. */
const INDEX_CHARS = 3;
/** A longer text fills the card itself: it starts in the corner instead of having an index. */
const MAX_INDEXED_TEXT = 16;

/** Not in every browser a guest may bring (Firefox before 125); there a joined emoji may be cut. */
const segmenter = 'Segmenter' in Intl ? new Intl.Segmenter() : null;
/** What a reader sees as one character: an emoji built from several code points stays whole. */
const characters = (text: string) =>
  segmenter ? Array.from(segmenter.segment(text), (s) => s.segment) : Array.from(text);

function shorten(word: string): string {
  const chars = characters(word);
  if (chars.length <= INDEX_CHARS) return word;
  // "1000" must not read as 100.
  if (/\d/.test(word)) return `${chars.slice(0, INDEX_CHARS - 1).join('')}…`;
  return chars.slice(0, INDEX_CHARS).join('');
}

/** The lines of the index; none for an empty text and for one that is too long for an index. */
export function customCardIndex(text: string): string[] {
  const trimmed = text.trim();
  if (!trimmed || characters(trimmed).length > MAX_INDEXED_TEXT) return [];
  const words = trimmed.split(/\s+/);
  const shown = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  return shown.map(shorten);
}
