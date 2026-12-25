import {
  assignTab,
  DRUM_KICK_LANE,
  drumLaneOfVoice,
  drumVoiceOfKey,
  STRING_TUNINGS,
  topLine,
  type DrumVoice,
  type Hand,
  type InstrumentKind,
  type ScoreNote,
  type ScorePart,
  type StrumDirection,
  type UltraStarKind,
} from '../../../../modules/music-score';
import { STAGE_INSTRUMENTS } from './instruments';

export type Judgement = 'perfect' | 'good' | 'miss' | 'learn';

/** A note as the stage plays and scores it. `lane` is the pitch, string, or drum lane depending on the view. */
export interface StageNote {
  id: number;
  t: number;
  dur: number;
  pitch: number;
  lane: number;
  fret?: number;
  syl?: string;
  /** Drums: the written instrument and articulation. */
  drum?: DrumVoice;
  /** Drums: sticking, when the score has it. */
  hand?: Hand;
  /** Guitar strokes: strum direction (#634, `strumDirection.ts`). */
  strum?: StrumDirection;
  /** Pitch view: the note's kind in a karaoke `.txt`, which decides how it is judged (#1626). */
  ultrastar?: UltraStarKind;
  judged: Judgement | null;
  /** Beats sung on pitch (pitch view). */
  acc: number;
  /**
   * Signed pitch deviation in cents: the hit's (microphone) or the mean while sung on pitch;
   * absent for exact inputs (MIDI, keys) and notes never sounded.
   */
  cents?: number;
  /** Learn mode, pitch view: the player found the note, so the song may move on. */
  started: boolean;
}

const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const pitchClassName = (midi: number) => NOTE_NAMES[((midi % 12) + 12) % 12];
export const noteName = (midi: number) => `${pitchClassName(midi)}${Math.floor(midi / 12) - 1}`;

/**
 * One note per pitch and onset, as long as the longest: a unison of two voices or a doubled MIDI
 * note is a single key press, and its twin could never be hit (#1620). A unison the tab writes on
 * two strings stays.
 */
function mergeUnisons(notes: ScoreNote[]): ScoreNote[] {
  const out: ScoreNote[] = [];
  const seen = new Map<string, number[]>();
  for (const n of notes) {
    const key = `${Math.round(n.t * 1000)}:${n.pitch}`;
    const at = seen.get(key) ?? [];
    const twin = at.find((i) => !out[i].tab || !n.tab || out[i].tab.string === n.tab.string);
    if (twin === undefined) {
      seen.set(key, [...at, out.length]);
      out.push(n);
      continue;
    }
    const first = out[twin];
    const dur = Math.max(first.dur, n.dur);
    out[twin] = { ...n, ...first, dur, syl: first.syl || n.syl, tab: first.tab ?? n.tab };
  }
  return out;
}

/** Turns a score part into the notes one instrument plays: tab positions, drum lanes or a single sung line. */
export function buildChart(part: ScorePart, kind: InstrumentKind): StageNote[] {
  const view = STAGE_INSTRUMENTS[kind].view;
  let notes: Omit<StageNote, 'id' | 'judged' | 'acc' | 'started'>[];
  if (view === 'strings') {
    notes = assignTab(mergeUnisons(part.notes), STRING_TUNINGS[kind] ?? STRING_TUNINGS.guitar!);
  } else if (view === 'drums') {
    const seen = new Set<string>();
    notes = part.notes
      .map((n) => {
        const drum = part.isDrum ? (n.drum ?? drumVoiceOfKey(n.pitch)) : undefined;
        // the written voice picks the lane (a MusicXML "Tambourine" is percussion whatever its key)
        const lane = drum ? drumLaneOfVoice(drum) : [DRUM_KICK_LANE, 2, 1, 3, 0][n.pitch % 5];
        return { ...n, lane, drum };
      })
      .filter((n) => {
        const key = `${Math.round(n.t * 1000)}:${n.lane}:${n.drum ?? ''}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  } else if (view === 'pitch') {
    notes = topLine(part.notes).map((n) => ({ ...n, lane: n.pitch }));
  } else {
    notes = mergeUnisons(part.notes).map((n) => ({ ...n, lane: n.pitch }));
  }
  return notes
    .sort((a, b) => a.t - b.t || a.lane - b.lane)
    .map((n, id) => ({
      ...n,
      // keys and strings play the written pitch, whatever the kind
      ultrastar: view === 'pitch' ? n.ultrastar : undefined,
      id,
      judged: null,
      acc: 0,
      started: false,
    }));
}

export interface PitchRange {
  lo: number;
  hi: number;
  median: number;
}

export function pitchRange(notes: StageNote[]): PitchRange {
  const ps = notes.map((n) => n.pitch).sort((a, b) => a - b);
  if (!ps.length) return { lo: 55, hi: 72, median: 60 };
  return { lo: ps[0], hi: ps[ps.length - 1], median: ps[ps.length >> 1] };
}

/** First note index with t >= beat (notes sorted by t). */
export function lowerBound(notes: { t: number }[], beat: number): number {
  let lo = 0;
  let hi = notes.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (notes[mid].t < beat) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
