/** One centred lyric line on the canvas, in the direction its text is written in. */
import { lineDirection, visualRuns, type DirectionRun } from '../../../../modules/music-score';
import { syllableText, type LyricLine } from '../logic/vocalLane';
import { clamp, FONT_BODY, STAGE, type Ctx } from './common';

/** A stretch of the line's string in one colour; `share` of it (0–1) is already sung. */
interface Span {
  start: number;
  end: number;
  color: string;
  share: number;
}

interface LyricLineStyle {
  size: number;
  /** Colour of what is sung. */
  color: string;
  /** The line after the current one: one faint colour. */
  dim: boolean;
}

/**
 * The ink faded onto the strip's background. An opaque colour: joined letters overlap a little, and a
 * translucent one would show a bright dot at every joint.
 */
function fadedInk(share: number): string {
  const channels = [16, 8, 0].map((shift) => {
    const [ink, ground] = [STAGE.ink, STAGE.bgBottom].map(
      (hex) => (parseInt(hex.slice(1), 16) >> shift) & 255,
    );
    return Math.round(ground + (ink - ground) * share);
  });
  return `rgb(${channels.join(',')})`;
}

/** The colours along the string; neighbours of one colour are one span, so no edge cuts a letter. */
function spansOf(line: LyricLine, beat: number, { color, dim }: LyricLineStyle): Span[] {
  const spans: Span[] = [];
  const ink = fadedInk(dim ? 0.45 : 0.7);
  let start = 0;
  for (const n of line.notes) {
    const end = start + syllableText(n.syl).length;
    const done = n.t + n.dur <= beat;
    const active = !dim && beat >= n.t && !done;
    const span = {
      start,
      end,
      color: active ? STAGE.ink : done && !dim ? color : ink,
      share: active ? clamp((beat - n.t) / n.dur, 0, 1) : 0,
    };
    const last = spans[spans.length - 1];
    if (last && !active && last.color === span.color) last.end = end;
    else spans.push(span);
    start = end;
  }
  return spans;
}

/** Width of the first `length` letters of `text`; a cut inside a word keeps the letter joined. */
function widthOfStart(g: Ctx, text: string, length: number): number {
  const joiner = /^[\p{L}\p{M}]/u.test(text.slice(length)) ? '\u200d' : '';
  return g.measureText(text.slice(0, length) + joiner).width;
}

/** Draws a run as one string per colour, clipped to where that colour's letters stand. */
function drawRun(
  g: Ctx,
  text: string,
  run: DirectionRun,
  spans: Span[],
  x: number,
  y: number,
  style: LyricLineStyle,
) {
  const { size } = style;
  const width = g.measureText(text).width;
  const sign = run.dir === 'ltr' ? 1 : -1;
  /** Where reading begins; distances below run from here in the reading direction. */
  const origin = run.dir === 'ltr' ? x : x + width;
  /** Distance of letter `i`; between colours on a whole pixel, which leaves no seam. */
  const distance = (i: number) => {
    if (i <= run.start) return 0;
    if (i >= run.end) return width;
    const start = Math.min(width, widthOfStart(g, text, i - run.start));
    return sign * (Math.round(origin + sign * start) - origin);
  };
  const paint = (from: number, to: number, color: string) => {
    g.save();
    g.beginPath();
    g.rect(origin + sign * (sign > 0 ? from : to), y - size * 1.5, to - from, size * 2.2);
    g.clip();
    g.fillStyle = color;
    g.fillText(text, x, y);
    g.restore();
  };
  /** Letters may reach a little over the ends of the run. */
  const overhang = size / 4;
  for (const span of spans) {
    if (span.end <= run.start || span.start >= run.end) continue;
    const from = distance(span.start);
    const to = distance(span.end);
    const first = span.start <= run.start ? -overhang : from;
    paint(first, span.end >= run.end ? width + overhang : to, span.color);
    // the sung share of the active syllable, karaoke style
    if (span.share > 0) paint(first, from + (to - from) * span.share, style.color);
  }
}

/** Draws `line` around `cx` on the baseline `y`. */
export function drawLyricLine(
  g: Ctx,
  line: LyricLine,
  beat: number,
  cx: number,
  y: number,
  style: LyricLineStyle,
) {
  g.save();
  g.font = `700 ${style.size}px ${FONT_BODY}`;
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  const syllables = line.notes.map((n) => ({ text: syllableText(n.syl) }));
  const text = syllables.map((s) => s.text).join('');
  const runs = visualRuns(text, lineDirection(syllables)).map((run) => {
    const part = text.slice(run.start, run.end);
    return { run, part, width: g.measureText(part).width };
  });
  const spans = spansOf(line, beat, style);
  let x = cx - runs.reduce((sum, r) => sum + r.width, 0) / 2;
  for (const { run, part, width } of runs) {
    g.direction = run.dir;
    drawRun(g, part, run, spans, x, y, style);
    x += width;
  }
  g.restore();
}
