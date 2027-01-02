import { findCoda, findSegno, readNav, type BarNav } from './musicXmlNav';
import { kid, kids, num, text } from './xmlDom';

const MAX_PLAYED_BARS = 20000;
const MAX_ENDING_RANGE = 100;

export interface BarInfo {
  len: number;
  forward: boolean;
  backward: boolean;
  times: number;
  endings: number[] | null;
  /** Segno, coda, D.C., D.S., To Coda and Fine, merged over all parts. */
  nav?: BarNav | null;
}

/** Numbers of an ending bracket: "1, 2", also the range "1-3"; empty when there is none. */
function endingNumbers(written: string): number[] {
  const ranges = [...written.matchAll(/(\d+)(?:\.?\s*[-–]\s*(\d+))?/g)];
  return ranges
    .flatMap(([, from, to = from]) => {
      const length = Math.min(Math.max(Number(to) - Number(from), 0), MAX_ENDING_RANGE) + 1;
      return Array.from({ length }, (_, k) => Number(from) + k);
    })
    .filter(Boolean);
}

/**
 * Numbers of a bracket without a readable one that starts after the bars `before`. After a
 * bracket that repeats or jumps back it is the first pass the brackets before it leave free;
 * otherwise play runs on into it in the same pass.
 */
function unnumberedEnding(before: BarInfo[]): number[] {
  const last = before.length - 1;
  const { endings: previous, backward, nav } = before[last] ?? {};
  if (!previous) return [1];
  if (!backward && !nav?.dacapo && nav?.dalsegno === undefined) return previous;
  const [from, to] = endingGroup(before, last);
  const taken = new Set(before.slice(from, to + 1).flatMap((b) => b.endings ?? []));
  let free = 1;
  while (taken.has(free)) free++;
  return [free];
}

/** Bar lengths, repeats and endings, read from the first part, and the jump marks of all parts. */
export function readBars(firstPart: Element, allParts: Element[]): BarInfo[] {
  const bars: BarInfo[] = [];
  let beats = 4;
  let beatType = 4;
  let div = 1;
  let ending: number[] | null = null;
  const unnumbered: { numbers: number[]; start: number }[] = [];
  for (const m of kids(firstPart, 'measure')) {
    const bar: BarInfo = {
      len: 0,
      forward: false,
      backward: false,
      times: 2,
      endings: null,
    };
    let pos = 0;
    let maxPos = 0;
    let last = 0;
    let endingStops = false;
    for (const c of kids(m)) {
      if (c.tagName === 'attributes') {
        div = num(c, 'divisions', div) || div;
        const time = c.getElementsByTagName('time')[0];
        if (time && text(time, 'beats')) {
          beats = parseInt(text(time, 'beats') || '4', 10) || beats;
          beatType = num(time, 'beat-type', beatType) || beatType;
        }
      } else if (c.tagName === 'note') {
        if (kid(c, 'grace')) continue;
        const d = num(c, 'duration');
        if (kid(c, 'chord')) {
          maxPos = Math.max(maxPos, last + d);
          continue;
        }
        last = pos;
        pos += d;
        maxPos = Math.max(maxPos, pos);
      } else if (c.tagName === 'backup') pos -= num(c, 'duration');
      else if (c.tagName === 'forward') {
        pos += num(c, 'duration');
        maxPos = Math.max(maxPos, pos);
      } else if (c.tagName === 'barline') {
        const rep = c.getElementsByTagName('repeat')[0];
        if (rep?.getAttribute('direction') === 'forward') bar.forward = true;
        if (rep?.getAttribute('direction') === 'backward') {
          bar.backward = true;
          bar.times = Number(rep.getAttribute('times')) || 2;
        }
        const end = c.getElementsByTagName('ending')[0];
        const type = end?.getAttribute('type');
        if (type === 'start') {
          ending = endingNumbers(end?.getAttribute('number') ?? '');
          if (!ending.length) unnumbered.push({ numbers: ending, start: bars.length });
        }
        if (type === 'stop' || type === 'discontinue') endingStops = true;
      }
    }
    bar.endings = ending;
    if (endingStops) ending = null;
    const declared = (beats * 4) / beatType;
    bar.len = m.getAttribute('implicit') === 'yes' && maxPos > 0 ? maxPos / div : declared;
    bars.push(bar);
  }
  for (const pe of allParts) {
    kids(pe, 'measure').forEach((m, i) => {
      if (i >= bars.length) return;
      const nav = readNav(m);
      if (nav) bars[i].nav = { ...nav, ...bars[i].nav };
    });
  }
  // in written order, after the jump marks: each one counts on from the brackets before it
  for (const { numbers, start } of unnumbered)
    numbers.push(...unnumberedEnding(bars.slice(0, start)));
  return bars;
}

type PlayBar = Pick<BarInfo, 'forward' | 'backward' | 'times' | 'endings' | 'nav'>;

const sameEndings = (a: number[] | null, b: number[] | null) =>
  !!a && !!b && a.length === b.length && a.every((n, k) => n === b[k]);

/** First and last bar of the neighbouring bars with the same ending numbers as bar `i`. */
function sameEndingRun(bars: PlayBar[], i: number): [from: number, to: number] {
  const joined = (k: number) => sameEndings(bars[k]?.endings ?? null, bars[k + 1]?.endings ?? null);
  let from = i;
  let to = i;
  while (joined(from - 1)) from--;
  while (joined(to)) to++;
  return [from, to];
}

/** Bar from `from` to `to` whose repeat sign closes no repeat started there, -1 without one. */
function outerRepeatSign(bars: PlayBar[], from: number, to: number): number {
  let open = false;
  for (let j = from; j <= to; j++) {
    if (bars[j].forward) open = true;
    if (!bars[j].backward) continue;
    if (!open) return j;
    open = false;
  }
  return -1;
}

/**
 * First and last bar of the ending bracket that holds bar `i`. A first ending is over at the sign
 * that repeats the section around it: bars after it with the same number belong to a next first
 * ending (":| |:") or to an ending without a stop.
 */
function bracketOf(bars: PlayBar[], i: number): [from: number, to: number] {
  const [from, to] = sameEndingRun(bars, i);
  const sign = bars[i].endings?.includes(1) ? outerRepeatSign(bars, from, to) : -1;
  if (sign < 0) return [from, to];
  return i <= sign ? [from, sign] : [sign + 1, to];
}

/**
 * True when the repeat start of bar `i` lies inside an ending of the section around it
 * ("[2. |: … :|"). A repeat start at a first ending opens a new section instead, unless its
 * bracket began before it or also has the sign that repeats the section around it.
 */
function startsInsideEnding(bars: PlayBar[], i: number): boolean {
  const { forward, endings } = bars[i];
  if (!forward || !endings) return false;
  if (!endings.includes(1)) return true;
  const [from, to] = sameEndingRun(bars, i);
  const sign = outerRepeatSign(bars, from, to);
  return sign < 0 ? from < i : i <= sign;
}

/** True when the repeat start of bar `i` opens a section of its own. */
const startsSection = (bars: PlayBar[], i: number) =>
  bars[i].forward && !startsInsideEnding(bars, i);

/** The neighbouring ending brackets around bar `i` ("1.", "2.", "3."), as first and last bar. */
function endingGroup(bars: PlayBar[], i: number): [from: number, to: number] {
  let from = i;
  let to = i;
  while (from > 0 && !startsSection(bars, from) && bars[from - 1].endings) from--;
  while (to + 1 < bars.length && !startsSection(bars, to + 1) && bars[to + 1].endings) to++;
  return [from, to];
}

/** Highest ending number in bars `from` to `to`, 0 without endings. */
const highestEnding = (bars: PlayBar[], from: number, to: number) =>
  Math.max(0, ...bars.slice(from, to + 1).flatMap((b) => b.endings ?? []));

/**
 * True when the ending bracket that holds bar `i` is the last pass: it has the highest number
 * of its group and its repeat sign, if any, does not ask for a pass after it. The sign of a
 * repeat inside the bracket does not count.
 */
function isFinalEnding(bars: PlayBar[], i: number): boolean {
  const highest = highestEnding(bars, ...endingGroup(bars, i));
  if (!bars[i].endings?.includes(highest)) return false;
  const [from, to] = bracketOf(bars, i);
  let inside = false;
  for (let j = from; j <= to; j++) {
    if (startsInsideEnding(bars, j)) inside = true;
    if (!bars[j].backward) continue;
    if (!inside && bars[j].times > highest) return false;
    inside = false;
  }
  return true;
}

/** True when bar `i` is the first one after endings that repeat back: that section is over. */
function followsRepeatedEndings(bars: PlayBar[], i: number): boolean {
  if (i === 0 || bars[i].endings || !bars[i - 1].endings) return false;
  const [from, to] = endingGroup(bars, i - 1);
  return bars.slice(from, to + 1).some((b) => b.backward);
}

/** A repeated section while it is played. */
interface Section {
  start: number;
  pass: number;
  /** For a repeat inside an ending: the last bar of that bracket, and the section around it. */
  inside?: { end: number; outer: Section };
}

/** Passes of `section` that the repeat sign of bar `i` asks for. */
function passesOf(bars: PlayBar[], { start, inside }: Section, i: number): number {
  // the bracket around a repeat numbers the passes of the outer section
  if (inside && i <= inside.end) return bars[i].times;
  const to = bars[i].endings ? endingGroup(bars, i)[1] : i;
  return Math.max(bars[i].times, highestEnding(bars, inside ? inside.end + 1 : start, to));
}

/** True when the sign that ends a repeat inside an ending also has to repeat the outer section. */
function repeatsOuter(bars: PlayBar[], { end, outer }: { end: number; outer: Section }, i: number) {
  return (
    !bars.slice(i + 1, end + 1).some((b) => b.backward) &&
    outer.pass < highestEnding(bars, ...endingGroup(bars, i))
  );
}

/**
 * Order in which written bars are played: repeats and numbered endings written out, then
 * D.C. / D.S. jumps (each taken once), "To Coda" and "Fine" (both only after such a jump).
 * A section with endings is repeated until its highest ending was played, whatever `times` says.
 * A repeat inside an ending is played within that pass of the section around it.
 * After a D.C. / D.S. repeats are not taken again and only final endings are played.
 */
export function playOrder(bars: PlayBar[]): number[] {
  const order: number[] = [];
  const navs = bars.map((b) => b.nav);
  const taken = new Set<string>();
  let i = 0;
  let section: Section = { start: 0, pass: 1 };
  let repeated = false;
  let afterJump = false;
  const jumpTo = (target: number) => {
    i = target;
    section = { start: target, pass: 1 };
  };
  const repeat = () => {
    section.pass++;
    i = section.start;
    repeated = true;
  };
  while (i < bars.length && order.length < MAX_PLAYED_BARS) {
    const bar = bars[i];
    const entered = !repeated;
    repeated = false;
    // a section that starts in the last bracket goes on after it
    const goesOn = section.inside?.end === i - 1;
    if (entered && (startsSection(bars, i) || (!goesOn && followsRepeatedEndings(bars, i))))
      section = { start: i, pass: 1 };
    const inBracket = !!section.inside && i <= section.inside.end;
    const skip =
      !!bar.endings &&
      !inBracket &&
      (afterJump ? !isFinalEnding(bars, i) : !bar.endings.includes(section.pass));
    if (skip) {
      i++;
      continue;
    }
    if (entered && startsInsideEnding(bars, i)) {
      const outer = inBracket && section.inside ? section.inside.outer : section;
      section = { start: i, pass: 1, inside: { end: bracketOf(bars, i)[1], outer } };
    }
    order.push(i);
    if (bar.backward) {
      if (!afterJump && section.pass < passesOf(bars, section, i)) {
        repeat();
        continue;
      }
      const inside = section.inside;
      if (inside && i <= inside.end) {
        section = inside.outer;
        if (!afterJump && repeatsOuter(bars, inside, i)) {
          repeat();
          continue;
        }
      } else if (!bar.endings) {
        // after the last ending, `followsRepeatedEndings` starts the next section
        section = { start: i + 1, pass: 1 };
      }
    }
    const nav = bar.nav;
    if (afterJump && nav?.fine) break;
    if (afterJump && nav?.tocoda !== undefined && !taken.has(`c${i}`)) {
      const target = findCoda(navs, nav.tocoda, i);
      if (target >= 0) {
        taken.add(`c${i}`);
        jumpTo(target);
        continue;
      }
    }
    if ((nav?.dacapo || nav?.dalsegno !== undefined) && !taken.has(`j${i}`)) {
      const target = nav.dacapo ? 0 : findSegno(navs, nav.dalsegno ?? '', i);
      if (target >= 0) {
        taken.add(`j${i}`);
        afterJump = true;
        jumpTo(target);
        continue;
      }
    }
    i++;
  }
  return order;
}
