/**
 * Writing direction of lyrics. A song's language does not depend on the app's, so every line gets its
 * direction from its own letters.
 */
interface Syllable {
  text: string;
}

export type TextDirection = 'ltr' | 'rtl';

/** A letter of a script written from right to left (by extension: Arabic's stretching sign is shared). */
const RTL_LETTER =
  /[\p{Script_Extensions=Hebrew}\p{Script_Extensions=Arabic}\p{Script_Extensions=Syriac}\p{Script_Extensions=Thaana}\p{Script_Extensions=Nko}]/u;

/** Direction a lyric line runs in: its first letter decides, whatever the app's language is. */
export function lineDirection(notes: readonly Syllable[]): TextDirection {
  for (const { text } of notes) {
    const letter = /\p{L}/u.exec(text);
    if (letter) return RTL_LETTER.test(letter[0]) ? 'rtl' : 'ltr';
  }
  return 'ltr';
}

/**
 * How the syllables of a line are laid out in HTML. The browser orders boxes by the line's direction
 * and never looks at the letters inside, so a line with letters written from right to left has to be
 * plain inline text: that also keeps a quote in the other direction in order and Arabic letters
 * joined across syllables.
 */
export function syllableDisplay(notes: readonly Syllable[]): 'inline' | 'inline-block' {
  return notes.some(({ text }) => RTL_LETTER.test(text)) ? 'inline' : 'inline-block';
}

/** A stretch of a line written in one direction; `start` and `end` index the line's string. */
export interface DirectionRun {
  start: number;
  end: number;
  dir: TextDirection;
}

/** Numbers run from left to right in every script, with the signs inside and around them. */
const NUMBER = /[#$€£]*\p{Nd}+(?:[.,:/+-]\p{Nd}+)*[%°€$£]*/gu;
/** Vowel marks and invisible joiners belong to the letter before them. */
const ATTACHED = /[\p{M}\p{Cf}]/u;

type CharKind = 'ltr' | 'rtl' | 'number' | 'neutral';

/** The kind of every UTF-16 unit; a number after a left-to-right letter is part of that text. */
function charKinds(text: string, base: TextDirection): CharKind[] {
  const kinds: CharKind[] = [];
  for (const char of text) {
    let kind: CharKind = 'neutral';
    if (ATTACHED.test(char)) kind = kinds[kinds.length - 1] ?? 'neutral';
    else if (/\p{L}/u.test(char)) kind = RTL_LETTER.test(char) ? 'rtl' : 'ltr';
    for (let i = 0; i < char.length; i++) kinds.push(kind);
  }
  for (const match of text.matchAll(NUMBER)) {
    const before = kinds.slice(0, match.index).filter((k) => k === 'ltr' || k === 'rtl');
    const kind = (before[before.length - 1] ?? base) === 'ltr' ? 'ltr' : 'number';
    kinds.fill(kind, match.index, match.index + match[0].length);
  }
  return kinds;
}

/** The side a neighbour pulls a sign to; numbers count as right to left, nothing as the line. */
function sideOf(kind: CharKind | undefined, base: TextDirection): TextDirection {
  if (!kind || kind === 'neutral') return base;
  return kind === 'ltr' ? 'ltr' : 'rtl';
}

const BRACKETS: Record<string, string> = { '(': ')', '[': ']', '{': '}' };

/** Index pairs of the brackets that belong together, in the order they open. */
function bracketPairs(text: string): [number, number][] {
  const open: { close: string; at: number }[] = [];
  const pairs: [number, number][] = [];
  for (let i = 0; i < text.length; i++) {
    if (BRACKETS[text[i]]) open.push({ close: BRACKETS[text[i]], at: i });
    const match = open.map((o) => o.close).lastIndexOf(text[i]);
    if (match >= 0) pairs.push([open.splice(match)[0].at, i]);
  }
  return pairs.sort((a, b) => a[0] - b[0]);
}

/**
 * Gives both brackets of a pair one direction (Unicode's rule N0), so `(yeah)` in a Hebrew line is not
 * torn apart: the line's when the text inside has some of it, else that of the text before them.
 */
function joinBrackets(text: string, kinds: CharKind[], base: TextDirection) {
  for (const [open, close] of bracketPairs(text)) {
    const inside = kinds.slice(open + 1, close).filter((k) => k !== 'neutral');
    if (inside.length === 0) continue;
    const before = kinds
      .slice(0, open)
      .filter((k) => k !== 'neutral')
      .pop();
    const kind = inside.some((k) => sideOf(k, base) === base) ? base : sideOf(before, base);
    kinds[open] = kind;
    kinds[close] = kind;
  }
}

/** Embedding depth per unit: even runs from left to right, odd from right to left. */
function levels(text: string, base: TextDirection): number[] {
  const kinds = charKinds(text, base);
  joinBrackets(text, kinds, base);
  const ltrLevel = base === 'ltr' ? 0 : 2;
  const levelOf = { ltr: ltrLevel, rtl: 1, number: 2, neutral: base === 'ltr' ? 0 : 1 };
  const result: number[] = [];
  for (let i = 0; i < kinds.length;) {
    let end = i + 1;
    if (kinds[i] === 'neutral') {
      // spaces and signs join the text around them when both sides agree, else the line
      while (kinds[end] === 'neutral') end++;
      const side = sideOf(kinds[i - 1], base);
      const level = levelOf[side === sideOf(kinds[end], base) ? side : 'neutral'];
      while (i < end) result[i++] = level;
    } else {
      result[i] = levelOf[kinds[i]];
      i = end;
    }
  }
  return result;
}

/**
 * The runs of a line in the order they stand on the screen, from left to right. For text drawn on a
 * canvas, where no layout tells which place a syllable got. It covers what lyrics contain, letters,
 * numbers and signs; it knows none of Unicode's explicit direction controls, and keeps a
 * percent sign on the right of a number in Arabic too.
 */
export function visualRuns(text: string, base: TextDirection): DirectionRun[] {
  const runs: (DirectionRun & { level: number })[] = [];
  levels(text, base).forEach((level, i) => {
    const last = runs[runs.length - 1];
    if (last?.level === level) last.end = i + 1;
    else runs.push({ start: i, end: i + 1, dir: level % 2 ? 'rtl' : 'ltr', level });
  });
  for (const level of [2, 1]) {
    for (let i = 0; i < runs.length; i++) {
      let end = i;
      while (end < runs.length && runs[end].level >= level) end++;
      if (end > i) runs.splice(i, end - i, ...runs.slice(i, end).reverse());
      i = end;
    }
  }
  return runs.map(({ start, end, dir }) => ({ start, end, dir }));
}
