/**
 * Points per note, so a passage sung twice counts once [ID: GAME-MELODIQ-REWIND-SCORE]
 *
 * The scoring engine adds points on every tick. They are kept per note: a note stops scoring once
 * it has given what it is worth, and a rewind takes back every note that is due again (#1463).
 */
import type { Note } from '../../logic/songVocals';
import type { SungSegment } from '../PitchVisualizer';
import { TRACK_MAX_POINTS } from './noteScoring';

/** Points a player has per note: track index → note index → points. */
export type NoteScores = Record<number, Record<number, number>>;

/** Smaller steps back are clock jitter or a resume after an audio source switch, not a rewind. */
const MIN_REWIND_SEC = 1;

/** Whether the song clock moved back between two scoring ticks of the playing song. */
export const isRewind = (previousSec: number, currentSec: number): boolean =>
  previousSec - currentSec > MIN_REWIND_SEC;

/** A track's score: the sum of its notes, never above the track maximum. */
export const trackScore = (noteScores: NoteScores, trackIndex: number): number =>
  Math.min(
    TRACK_MAX_POINTS,
    Object.values(noteScores[trackIndex] ?? {}).reduce((sum, points) => sum + points, 0),
  );

/**
 * Adds one tick's points to a note, unless the note already gave its worth. The tick that reaches
 * the worth counts in full: ticks do not end exactly on a note's end, and cutting them would
 * cost a perfect singer points on every note.
 */
export function addNotePoints(
  noteScores: NoteScores,
  hit: { trackIndex: number; noteIndex: number; points: number; noteWorth: number },
): void {
  const track = (noteScores[hit.trackIndex] ??= {});
  const scored = track[hit.noteIndex] ?? 0;
  if (scored < hit.noteWorth) track[hit.noteIndex] = scored + hit.points;
}

/** The points left after a rewind to `beat`: those of the notes that started before it. */
export function rewindNoteScores(
  noteScores: NoteScores,
  notesOf: (trackIndex: number) => readonly Note[],
  beat: number,
): NoteScores {
  const kept: NoteScores = {};
  for (const [track, scores] of Object.entries(noteScores)) {
    const notes = notesOf(Number(track));
    kept[Number(track)] = Object.fromEntries(
      Object.entries(scores).filter(([note]) => (notes[Number(note)]?.start ?? Infinity) < beat),
    );
  }
  return kept;
}

/** The sung segments left after a rewind to `beat`; one that spans it ends there. */
export function rewindSegments(
  segments: Record<number, SungSegment[]>,
  beat: number,
): Record<number, SungSegment[]> {
  const kept: Record<number, SungSegment[]> = {};
  for (const [note, list] of Object.entries(segments)) {
    const before = list
      .filter((s) => s.startBeat < beat)
      .map((s) => (s.endBeat > beat ? { ...s, endBeat: beat } : s));
    if (before.length > 0) kept[Number(note)] = before;
  }
  return kept;
}
