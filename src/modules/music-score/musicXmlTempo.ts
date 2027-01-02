import type { BarInfo } from './musicXmlBars';
import type { TempoMark } from './playedTempo';
import { kid, kids, num } from './xmlDom';

/**
 * Divisions a `<sound>` is moved from the running position: its own `<offset>`, else that of its
 * `<direction>`. The MusicXML schema moves the sound only with `sound="yes"`, but MuseScore writes
 * the real place of a tempo text as a bare `<offset>`, so only an explicit "no" is left out.
 */
function soundOffset(sound: Element, direction: Element | null): number {
  const holder = [sound, direction].find((el) => el && kid(el, 'offset'));
  if (!holder || kid(holder, 'offset')?.getAttribute('sound') === 'no') return 0;
  return num(holder, 'offset');
}

/** `<sound tempo>` marks of every bar of one part, ordered by their place in the bar. */
function readPartTempo(part: Element, bars: BarInfo[]): TempoMark[][] {
  let div = 1;
  return kids(part, 'measure')
    .slice(0, bars.length)
    .map((m, bar) => {
      const marks: TempoMark[] = [];
      let pos = 0;
      for (const c of kids(m)) {
        if (c.tagName === 'attributes') div = num(c, 'divisions', div) || div;
        else if (c.tagName === 'backup') pos -= num(c, 'duration');
        else if (c.tagName === 'forward') pos += num(c, 'duration');
        else if (c.tagName === 'note') {
          if (!kid(c, 'grace') && !kid(c, 'chord')) pos += num(c, 'duration');
        } else if (c.tagName === 'direction' || c.tagName === 'sound') {
          const direction = c.tagName === 'direction' ? c : null;
          const sound = direction ? kid(direction, 'sound') : c;
          const bpm = Number(sound?.getAttribute('tempo'));
          if (!sound || !(bpm > 0)) continue;
          const beat = (pos + soundOffset(sound, direction)) / div;
          marks.push({ bar, pos: Math.min(1, Math.max(0, beat / bars[bar].len)), bpm });
        }
      }
      return marks.sort((a, b) => a.pos - b.pos);
    });
}

/**
 * Tempo marks of the written bars. In each bar the first part with marks counts, so a mark written
 * in several parts is read once. A score without any uses its first metronome mark.
 */
export function readTempoMarks(parts: Element[], bars: BarInfo[], root: Element): TempoMark[] {
  const byPart = parts.map((p) => readPartTempo(p, bars));
  const marks = bars.flatMap((_, i) => byPart.find((p) => p[i]?.length)?.[i] ?? []);
  const perMinute = num(root, 'per-minute');
  return marks.length || perMinute <= 0 ? marks : [{ bar: 0, pos: 0, bpm: perMinute }];
}
