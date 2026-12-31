/**
 * Finds title, artist and year in the text of a photographed card [ID: GAME-TUNETRACE-CARD-TEXT]
 *
 * The photo is read twice: the first reading says where the text is and how the card is turned, the
 * second one reads that part straightened and enlarged (`cardPhoto.ts`).
 */
interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
export interface ReadWord {
  text: string;
  /** 0 to 100 */
  confidence: number;
  bbox: Box;
}
/** A line as the text recognition returns it (`Tesseract.Line`). */
export interface ReadLine extends ReadWord {
  words: ReadWord[];
  baseline: Box;
}

/** An empty text where nothing was found. */
export interface CardText {
  title: string;
  artist: string;
  year: string;
}

/** A square around the text of a card. */
interface TextArea {
  x: number;
  y: number;
  size: number;
  /** How far the text is turned clockwise, in radians. */
  angle: number;
}

const YEAR = /(?<!\d)(?:19|20)\d\d(?!\d)/;
const height = ({ y0, y1 }: Box) => y1 - y0;
const middle = ({ y0, y1 }: Box) => (y0 + y1) / 2;
const around = (boxes: readonly Box[]): Box => ({
  x0: Math.min(...boxes.map((b) => b.x0)),
  y0: Math.min(...boxes.map((b) => b.y0)),
  x1: Math.max(...boxes.map((b) => b.x1)),
  y1: Math.max(...boxes.map((b) => b.y1)),
});

/** Median angle of the lines, long ones counting more; text turned further than 20° is a misreading. */
function textAngle(lines: readonly ReadLine[]): number {
  const slopes = lines
    .filter((line) => line.confidence >= 50 && line.text.trim().length >= 4)
    .map(({ baseline: b }) => ({
      angle: Math.atan2(b.y1 - b.y0, b.x1 - b.x0),
      length: b.x1 - b.x0,
    }))
    .filter(({ angle, length }) => length > 0 && Math.abs(angle) < 0.35)
    .sort((a, b) => a.angle - b.angle);
  let left = slopes.reduce((sum, { length }) => sum + length, 0) / 2;
  return slopes.find(({ length }) => (left -= length) <= 0)?.angle ?? 0;
}

/** Where the readable words are, or `null` when there are none. */
export function findTextArea(lines: readonly ReadLine[]): TextArea | null {
  const boxes = lines
    .flatMap((line) => line.words)
    .filter((word) => word.confidence >= 60 && /[\p{L}\d]{2}/u.test(word.text))
    .map((word) => word.bbox);
  if (!boxes.length) return null;
  const all = around(boxes);
  const margin = Math.max(...boxes.map(height));
  return {
    x: (all.x0 + all.x1) / 2,
    y: middle(all),
    size: Math.max(all.x1 - all.x0, height(all)) + 2 * margin,
    angle: textAngle(lines),
  };
}

/** Whether `word` goes on in the row that ends with `last`: beside it, and of a similar size. */
function continues(last: Box, word: Box): boolean {
  const [small, tall] = [height(last), height(word)].sort((a, b) => a - b);
  const gap = word.x0 - last.x1;
  const shared = Math.min(last.y1, word.y1) - Math.max(last.y0, word.y0);
  return shared > 0.5 * small && small > 0.35 * tall && gap > -0.5 * tall && gap < 2.5 * tall;
}

/** Puts the words into rows again: on a tilted card the recognition tears lines apart. */
function toRows(lines: readonly ReadLine[]): ReadWord[] {
  const rows: ReadWord[][] = [];
  const words = lines
    .flatMap((line) => line.words)
    .filter((word) => word.confidence >= 30 && /[\p{L}\d&]/u.test(word.text))
    .sort((a, b) => a.bbox.x0 - b.bbox.x0);
  for (const word of words) {
    const row = rows.find((r) => continues(r[r.length - 1].bbox, word.bbox));
    if (row) row.push(word);
    else rows.push([word]);
  }
  return rows.map((row) => {
    const letters = row.reduce((sum, word) => sum + word.text.length, 0);
    return {
      text: row.map((word) => word.text).join(' '),
      confidence: row.reduce((sum, w) => sum + w.confidence * w.text.length, 0) / letters,
      bbox: around(row.map((word) => word.bbox)),
    };
  });
}

const join = (rows: readonly ReadWord[]) => rows.map((row) => row.text).join(' ');

/**
 * The year is the largest number that can be one. With text on both sides of it, the artist is above
 * and the title below; otherwise the widest gap parts the title from the artist under it. Both are
 * guesses, so the form offers to swap them.
 */
export function readCardText(lines: readonly ReadLine[]): CardText {
  const rows = toRows(lines);
  const yearRow = rows
    .filter((row) => YEAR.test(row.text))
    .sort((a, b) => height(b.bbox) - height(a.bbox))[0];
  const year = yearRow ? YEAR.exec(yearRow.text)![0] : '';
  const names = rows
    .filter((row) => row !== yearRow && row.confidence >= 50 && /\p{L}{2}/u.test(row.text))
    .sort((a, b) => middle(a.bbox) - middle(b.bbox));
  if (yearRow) {
    const below = names.findIndex((row) => middle(row.bbox) >= middle(yearRow.bbox));
    if (below > 0) {
      return { artist: join(names.slice(0, below)), title: join(names.slice(below)), year };
    }
  }
  const gaps = names.slice(1).map((row, i) => row.bbox.y0 - names[i].bbox.y1);
  const cut = gaps.indexOf(Math.max(...gaps)) + 1 || 1;
  return { title: join(names.slice(0, cut)), artist: join(names.slice(cut)), year };
}

const countFound = (text: CardText) => Object.values(text).filter(Boolean).length;
export const isComplete = (text: CardText): boolean => countFound(text) === 3;

/** The reading that found most, the earlier one if equal; its year may come from another one. */
export function bestCardText(readings: readonly CardText[]): CardText {
  const [best, ...others] = [...readings].sort((a, b) => countFound(b) - countFound(a));
  return { ...best, year: best.year || (others.find((other) => other.year)?.year ?? '') };
}
