import { findCoda, findSegno, readNav, type BarNav } from './musicXmlNav';
import { kid, kids, num, text } from './xmlDom';

const MAX_PLAYED_BARS = 20000;

export interface BarInfo {
  len: number;
  forward: boolean;
  backward: boolean;
  times: number;
  endings: number[] | null;
  tempo: number | null;
  /** Segno, coda, D.C., D.S., To Coda and Fine, merged over all parts. */
  nav?: BarNav | null;
}

/** Bar lengths, repeats, endings and tempo marks, read from the first part. */
export function readBars(firstPart: Element, allParts: Element[], root: Element): BarInfo[] {
  const bars: BarInfo[] = [];
  let beats = 4;
  let beatType = 4;
  let div = 1;
  let ending: number[] | null = null;
  for (const m of kids(firstPart, 'measure')) {
    const bar: BarInfo = {
      len: 0,
      forward: false,
      backward: false,
      times: 2,
      endings: null,
      tempo: null,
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
        if (type === 'start')
          ending = (end?.getAttribute('number') || '1')
            .split(/[,\s]+/)
            .map(Number)
            .filter(Boolean);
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
      if (bars[i].tempo) return;
      for (const s of Array.from(m.getElementsByTagName('sound'))) {
        const t = Number(s.getAttribute('tempo'));
        if (t > 0) {
          bars[i].tempo = t;
          break;
        }
      }
    });
  }
  if (bars.length && !bars.some((b) => b.tempo)) {
    const pm = num(root, 'per-minute');
    if (pm > 0) bars[0].tempo = pm;
  }
  return bars;
}

type PlayBar = Pick<BarInfo, 'forward' | 'backward' | 'times' | 'endings' | 'nav'>;

const sameEndings = (a: number[] | null, b: number[] | null) =>
  !!a && !!b && a.length === b.length && a.every((n, k) => n === b[k]);

/** The neighbouring ending brackets around bar `i` ("1.", "2.", "3."), as first and last bar. */
function endingGroup(bars: PlayBar[], i: number): [from: number, to: number] {
  let from = i;
  let to = i;
  while (from > 0 && !bars[from].forward && bars[from - 1].endings) from--;
  while (to + 1 < bars.length && !bars[to + 1].forward && bars[to + 1].endings) to++;
  return [from, to];
}

/** Highest ending number in bars `from` to `to`, 0 without endings. */
const highestEnding = (bars: PlayBar[], from: number, to: number) =>
  Math.max(0, ...bars.slice(from, to + 1).flatMap((b) => b.endings ?? []));

/** Passes of the section from `repeatStart` that the repeat sign of bar `i` closes. */
function passesOf(bars: PlayBar[], repeatStart: number, i: number): number {
  const to = bars[i].endings ? endingGroup(bars, i)[1] : i;
  return Math.max(bars[i].times, highestEnding(bars, repeatStart, to));
}

/**
 * True when the ending bracket that holds bar `i` is the last pass: it has the highest number
 * of its group and its repeat sign, if any, does not ask for a pass after it.
 */
function isFinalEnding(bars: PlayBar[], i: number): boolean {
  const highest = highestEnding(bars, ...endingGroup(bars, i));
  if (!bars[i].endings?.includes(highest)) return false;
  for (let j = i; j < bars.length && sameEndings(bars[j].endings, bars[i].endings); j++)
    if (bars[j].backward && bars[j].times > highest) return false;
  return true;
}

/** True when bar `i` is the first one after endings that repeat back: that section is over. */
function followsRepeatedEndings(bars: PlayBar[], i: number): boolean {
  if (i === 0 || bars[i].endings || !bars[i - 1].endings) return false;
  const [from, to] = endingGroup(bars, i - 1);
  return bars.slice(from, to + 1).some((b) => b.backward);
}

/**
 * Order in which written bars are played: repeats and numbered endings written out, then
 * D.C. / D.S. jumps (each taken once), "To Coda" and "Fine" (both only after such a jump).
 * A section with endings is repeated until its highest ending was played, whatever `times` says.
 * After a D.C. / D.S. repeats are not taken again and only final endings are played.
 */
export function playOrder(bars: PlayBar[]): number[] {
  const order: number[] = [];
  const navs = bars.map((b) => b.nav);
  const taken = new Set<string>();
  let i = 0;
  let repeatStart = 0;
  let pass = 1;
  let jumped = false;
  let afterJump = false;
  const jumpTo = (target: number) => {
    i = target;
    repeatStart = target;
    pass = 1;
    jumped = false;
  };
  while (i < bars.length && order.length < MAX_PLAYED_BARS) {
    const bar = bars[i];
    if (!jumped && (bar.forward || followsRepeatedEndings(bars, i))) {
      repeatStart = i;
      pass = 1;
    }
    jumped = false;
    const skip = bar.endings
      ? afterJump
        ? !isFinalEnding(bars, i)
        : !bar.endings.includes(pass)
      : false;
    if (skip) {
      i++;
      continue;
    }
    order.push(i);
    if (bar.backward) {
      if (!afterJump && pass < passesOf(bars, repeatStart, i)) {
        pass++;
        i = repeatStart;
        jumped = true;
        continue;
      }
      // after the last ending, `followsRepeatedEndings` starts the next section
      if (!bar.endings) {
        pass = 1;
        repeatStart = i + 1;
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
