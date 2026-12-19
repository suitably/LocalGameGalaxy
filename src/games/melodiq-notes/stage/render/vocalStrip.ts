/** The vocal lane under the player panels: lyrics, optionally with pitch bars; no seat, no judging. */
import type { StageEngine } from '../engine/StageEngine';
import { piecePalette } from '../../../../lib/themeTokens';
import {
  laneFromScore,
  laneFromTxt,
  linesAt,
  scoreVocalPart,
  syllableText,
  type LyricLine,
  type VocalLane,
} from '../logic/vocalLane';
import { getVocalLaneMode } from '../logic/vocalLaneMode';
import { clamp, FONT_BODY, playLineX, roundRect, STAGE, withAlpha, type Ctx } from './common';

const LYRICS_H = 72;
const PITCH_MIN_H = 170;
const LOOK_BEATS = 12;
const COLOR = piecePalette.pink;

interface Cached {
  key: readonly unknown[];
  lane: VocalLane | null;
}
const cache = new WeakMap<StageEngine, Cached>();

/** The lane to show, or null: none in the song, or a player already sings the vocal part. */
export function vocalLaneOf(engine: StageEngine): VocalLane | null {
  const song = engine.song;
  if (!song || engine.players.some((p) => p.instrument.kind === 'vocals')) return null;
  const map = engine.recording?.map ?? null;
  const key = [song, engine.lyrics, map] as const;
  const hit = cache.get(engine);
  if (hit && hit.key.every((k, i) => k === key[i])) return hit.lane;
  const part = scoreVocalPart(song);
  const lane = part
    ? laneFromScore(part)
    : engine.lyrics && map
      ? laneFromTxt(engine.lyrics, map)
      : null;
  cache.set(engine, { key, lane });
  return lane;
}

/** Height of the strip at the bottom of the stage (0 when hidden). */
export function vocalStripHeight(engine: StageEngine, height: number): number {
  const mode = getVocalLaneMode();
  if (mode === 'off' || !vocalLaneOf(engine)) return 0;
  if (mode === 'lyrics') return Math.min(LYRICS_H, height * 0.3);
  return Math.min(Math.max(PITCH_MIN_H, Math.round(height * 0.3)), height * 0.45);
}

function drawLine(
  g: Ctx,
  line: LyricLine,
  beat: number,
  cx: number,
  y: number,
  size: number,
  dim: boolean,
) {
  g.font = `700 ${size}px ${FONT_BODY}`;
  const parts = line.notes.map((n) => ({ n, text: syllableText(n.syl) }));
  const total = parts.reduce((s, p) => s + g.measureText(p.text).width, 0);
  let x = cx - total / 2;
  for (const { n, text } of parts) {
    const width = g.measureText(text).width;
    const done = n.t + n.dur <= beat;
    const active = beat >= n.t && !done;
    g.fillStyle = dim
      ? withAlpha(STAGE.ink, 0.45)
      : done
        ? COLOR
        : active
          ? STAGE.ink
          : withAlpha(STAGE.ink, 0.7);
    g.fillText(text, x, y);
    if (active && !dim) {
      // the sung share of the active syllable, karaoke style
      const share = clamp((beat - n.t) / n.dur, 0, 1);
      g.save();
      g.beginPath();
      g.rect(x, y - size, width * share, size * 1.4);
      g.clip();
      g.fillStyle = COLOR;
      g.fillText(text, x, y);
      g.restore();
    }
    x += width;
  }
}

function drawBars(g: Ctx, lane: VocalLane, beat: number, w: number, h: number) {
  const hitX = playLineX(w);
  const pxPerBeat = (w - hitX) / LOOK_BEATS;
  const laneH = h / Math.max(1, lane.hi - lane.lo);
  const yOf = (pitch: number) => h - (pitch - lane.lo) * laneH;
  g.fillStyle = withAlpha(COLOR, 0.6);
  g.fillRect(hitX - 1, 0, 2, h);
  const from = beat - hitX / pxPerBeat;
  for (const n of lane.notes) {
    if (n.t + n.dur < from || n.t > beat + LOOK_BEATS) continue;
    const x = hitX + (n.t - beat) * pxPerBeat;
    const bw = Math.max(6, n.dur * pxPerBeat - 3);
    const bh = Math.max(4, laneH * 0.75);
    const y = yOf(n.pitch) - bh / 2;
    g.fillStyle = withAlpha(STAGE.ink, 0.06);
    g.strokeStyle = withAlpha(COLOR, n.t + n.dur <= beat ? 0.35 : 0.85);
    g.lineWidth = 1.5;
    roundRect(g, x, y, bw, bh, bh / 2);
    g.fill();
    g.stroke();
    const share = clamp((beat - n.t) / n.dur, 0, 1);
    if (share > 0) {
      g.fillStyle = withAlpha(COLOR, 0.5);
      roundRect(g, x, y, bw * share, bh, bh / 2);
      g.fill();
    }
  }
}

/** Draws the strip into `w`×`h` at the current origin. */
export function drawVocalStrip(g: Ctx, lane: VocalLane, beat: number, w: number, h: number) {
  g.fillStyle = withAlpha(STAGE.bgBottom, 0.92);
  g.fillRect(0, 0, w, h);
  g.fillStyle = withAlpha(COLOR, 0.45);
  g.fillRect(0, 0, w, 2);
  const lyricsH = Math.min(LYRICS_H, h);
  if (getVocalLaneMode() === 'pitch' && h > lyricsH) {
    g.save();
    g.beginPath();
    g.rect(0, 6, w, h - lyricsH - 6);
    g.clip();
    g.translate(0, 6);
    drawBars(g, lane, beat, w, h - lyricsH - 6);
    g.restore();
  }
  const { current, next } = linesAt(lane.lines, beat);
  const top = h - lyricsH;
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  if (current) drawLine(g, current, beat, w / 2, top + lyricsH * 0.48, 22, false);
  if (next) drawLine(g, next, beat, w / 2, top + lyricsH * 0.85, 15, true);
}
