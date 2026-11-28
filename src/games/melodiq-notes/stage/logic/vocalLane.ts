/**
 * The vocal lane: lyrics (and optionally pitch bars) shown on the stage without taking a seat, so the
 * band can sing along. Lyrics come from the score's vocal part, else from the song folder's karaoke
 * `.txt`, mapped onto the score's beats through the mix both are timed to.
 */
import {
  createAudioMap,
  parseUltraStarTxt,
  ultraStarToScore,
  type AudioMap,
  type ScorePart,
  type ScoreSong,
} from '../../../../modules/music-score';

/** What the lane shows: nothing, lyrics, or lyrics with pitch bars. */
export type VocalLaneMode = 'off' | 'lyrics' | 'pitch';

export interface LaneNote {
  t: number;
  dur: number;
  pitch: number;
  /** Lyric syllable; a trailing '-' means the word continues. */
  syl: string;
}

export interface LyricLine {
  start: number;
  end: number;
  notes: LaneNote[];
}

export interface VocalLane {
  notes: LaneNote[];
  lines: LyricLine[];
  lo: number;
  hi: number;
}

/** A karaoke `.txt` read for its lyrics: the first sung track and its beat-to-mix-seconds map. */
export interface TxtLyrics {
  part: ScorePart;
  map: AudioMap;
}

/** Without line breaks (MusicXML), a rest this long (beats) starts a new line. */
const LINE_GAP_BEATS = 2;
/** Without line breaks, a line ends after this many words. */
const MAX_LINE_WORDS = 8;

const sung = (part: ScorePart): LaneNote[] =>
  part.notes.flatMap((n) => (n.syl ? [{ t: n.t, dur: n.dur, pitch: n.pitch, syl: n.syl }] : []));

/** The first vocal part with lyrics, or null. */
export function scoreVocalPart(song: ScoreSong): ScorePart | null {
  return song.parts.find((p) => p.guess === 'vocals' && p.notes.some((n) => n.syl)) ?? null;
}

/** Reads a karaoke `.txt`; null when it has no sung notes or does not parse. */
export function readTxtLyrics(txt: string): TxtLyrics | null {
  try {
    const { song, marks } = ultraStarToScore(parseUltraStarTxt(txt));
    const part = song.parts[0];
    if (!part || !part.notes.some((n) => n.syl)) return null;
    return { part, map: createAudioMap(song, marks) };
  } catch {
    return null;
  }
}

/** Splits notes into lyric lines: at the given breaks, else at rests and after a few words. */
export function lyricLines(notes: LaneNote[], breaks?: number[]): LyricLine[] {
  const lines: LyricLine[] = [];
  let cur: LaneNote[] = [];
  let words = 0;
  const flush = () => {
    if (cur.length === 0) return;
    const last = cur[cur.length - 1];
    lines.push({ start: cur[0].t, end: last.t + last.dur, notes: cur });
    cur = [];
    words = 0;
  };
  for (const n of notes) {
    const prev = cur[cur.length - 1];
    if (prev) {
      const prevEnd = prev.t + prev.dur;
      const wordEnded = !prev.syl.endsWith('-');
      const split = breaks
        ? breaks.some((b) => b >= prevEnd - 1e-6 && b <= n.t + 1e-6)
        : n.t - prevEnd >= LINE_GAP_BEATS || (wordEnded && words >= MAX_LINE_WORDS);
      if (split) flush();
    }
    cur.push(n);
    if (!n.syl.endsWith('-')) words++;
  }
  flush();
  return lines;
}

function laneOf(notes: LaneNote[], breaks?: number[]): VocalLane | null {
  if (notes.length === 0) return null;
  const pitches = notes.map((n) => n.pitch);
  return {
    notes,
    lines: lyricLines(notes, breaks),
    lo: Math.min(...pitches) - 2,
    hi: Math.max(...pitches) + 2,
  };
}

/** The lane of a score's vocal part (stage beats are score beats). */
export function laneFromScore(part: ScorePart): VocalLane | null {
  return laneOf(sung(part), part.phraseBreaks);
}

/** The lane of a `.txt`, its beats moved onto the stage's beats via the shared mix (`stage` map). */
export function laneFromTxt(txt: TxtLyrics, stage: AudioMap): VocalLane | null {
  const toStage = (b: number) => stage.beatAt(txt.map.secAt(b));
  const notes = sung(txt.part).map((n) => {
    const t = toStage(n.t);
    return { ...n, t, dur: Math.max(0, toStage(n.t + n.dur) - t) };
  });
  return laneOf(notes, txt.part.phraseBreaks?.map(toStage));
}

/** The line being sung or coming next at `beat`, and the one after it. */
export function linesAt(
  lines: LyricLine[],
  beat: number,
): { current: LyricLine | null; next: LyricLine | null } {
  const i = lines.findIndex((l) => l.end > beat);
  if (i < 0) return { current: null, next: null };
  return { current: lines[i], next: lines[i + 1] ?? null };
}

/** A syllable as shown: without the continuation dash, with a space after a finished word. */
export const syllableText = (syl: string) => (syl.endsWith('-') ? syl.slice(0, -1) : `${syl} `);
