import type { Note } from '../../logic/songVocals';

/** Points a track sung perfectly is worth (UltraStar uses 10,000; Melodiq caps a track at 1,000). */
export const TRACK_MAX_POINTS = 1000;

/** Notes the scoring engine scores: not line breaks (`-`) or freestyle (`F`). */
export const isScoredNote = (n: Note): boolean => n.type !== '-' && n.type !== 'F';

/** Rap (`R`) and golden rap (`G`): a detected voice hits it, whatever the pitch. */
export const isRapNote = (n: Pick<Note, 'type'>): boolean => n.type === 'R' || n.type === 'G';

/** Golden (`*`) and golden rap (`G`) notes are worth the golden multiplier. */
export const isGoldenNote = (n: Pick<Note, 'type'>): boolean => n.type === '*' || n.type === 'G';

/** Index of the scored note sounding at `beat` (end inclusive; at a shared boundary the later note), or -1. */
export function activeNoteIndex(notes: readonly Note[], beat: number): number {
  for (let i = notes.length - 1; i >= 0; i--) {
    const n = notes[i];
    if (isScoredNote(n) && beat >= n.start && beat <= n.start + n.duration) return i;
  }
  return -1;
}

function computePointsPerBeat(notes: readonly Note[], golden: number): number {
  const totalBeats = notes
    .filter(isScoredNote)
    .reduce((sum, n) => sum + n.duration * (isGoldenNote(n) ? golden : 1), 0);
  return totalBeats > 0 ? TRACK_MAX_POINTS / totalBeats : 10;
}

/** Last result per track: the scoring loop asks for every singer on every frame. */
const pointsPerBeatCache = new WeakMap<readonly Note[], { golden: number; points: number }>();

/**
 * Points per beat so a perfectly sung track gives `TRACK_MAX_POINTS`; golden beats (`*`, `G`) count
 * `golden` times. Remembered per notes array, which must not be changed in place afterwards.
 */
export function pointsPerBeat(notes: readonly Note[], golden: number): number {
  const known = pointsPerBeatCache.get(notes);
  if (known?.golden === golden) return known.points;
  const points = computePointsPerBeat(notes, golden);
  pointsPerBeatCache.set(notes, { golden, points });
  return points;
}

/** A player's total: the rounded sum of the scores of all tracks. */
export const totalScore = (trackScores: Record<number, number>): number =>
  Math.round(Object.values(trackScores).reduce((a, b) => a + b, 0));

/** The score a running session shows for a player: the total over all parts, so it matches the final score. */
export const liveScore = (trackScores: Record<number, number>): number => totalScore(trackScores);
