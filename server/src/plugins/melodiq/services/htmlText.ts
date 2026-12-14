/**
 * Plain text from an HTML fragment of a scraped page (USDB search cells, lyrics textarea).
 */

const ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  '#39': "'",
  nbsp: ' ',
};

/** Removes tags and repeats until a pass changes nothing, so no removal can leave a tag behind. */
function removeTags(html: string): string {
  let text = html;
  let previous: string;
  do {
    previous = text;
    text = text.replace(/<[^>]+>/g, '');
  } while (text !== previous);
  return text;
}

/**
 * Tags removed, then the known entities decoded in a single pass, so `&amp;lt;` stays the text
 * `&lt;` and is not decoded a second time.
 */
export function htmlToText(html: string): string {
  return removeTags(html)
    .replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_match, name: string) => ENTITIES[name])
    .trim();
}
