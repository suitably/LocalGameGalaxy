/**
 * UltraStar TXT Lyric & Duet Parser
 *
 * Parses raw UltraStar-format `.txt` files into a structured `UltraStarSong` object. Shared by
 * Melodiq (karaoke) and Melodiq Notes (via `ultraStarToScore`), #566.
 *
 * ## UltraStar Format Overview
 * Lines beginning with `#` are header tags (e.g., `#BPM:120`, `#GAP:5000`).
 * Note lines follow the format: `TYPE START DURATION PITCH LYRICS`
 *
 * ### Note Types
 * | Type | Meaning |
 * |------|---------|
 * | `:`  | Normal note (scores points) |
 * | `*`  | Golden note (bonus multiplier) |
 * | `F`  | Freestyle note (no scoring) |
 * | `R`  | Rap note |
 * | `G`  | Golden rap note |
 * | `-`  | Line break marker |
 * | `B`  | Tempo change: `B START BPM` |
 *
 * ### Timing Conversion
 * `time_ms = (beat / BPM * 60_000 / 4) + GAP_ms`
 * where BPM is from the `#BPM` header and GAP from `#GAP`.
 *
 * ### Tempo changes and relative files
 * `B` lines give a new BPM from a beat on, for all tracks. Beats after a change are rescaled to
 * header-BPM beats (possibly fractional), so consumers keep one BPM and elapsed time stays right.
 * With `#RELATIVE:YES` beats (also of `B` lines) count from the current phrase: each `-` line moves
 * the track's offset by its second number (by its first when it is alone). Tracks start at 0.
 *
 * ### Duet Support
 * Lines starting with `P 1` or `P 2` switch the active track. Lines after `P 3` are sung by both
 * singers and go to both tracks (`ultrastarCommonLines.ts`, #2686).
 * Track names come from `#DUETSINGERP1` / `#DUETSINGERP2` headers.
 */
import { inTimeOrder, marksCommonLines, singerNumber } from './ultrastarCommonLines';

/** A single scored or structural note in an UltraStar song track. */
export interface UltraStarNote {
  /** Note type: `:` normal, `*` golden, `F` freestyle, `R` rap, `G` golden rap, `-` line break */
  type: string;
  /** Start beat (absolute, from the beginning of the song after GAP offset); fractional after a `B` change */
  start: number;
  /** Duration in beats; fractional after a `B` change */
  duration: number;
  /** MIDI pitch number (0 = silence for line breaks) */
  pitch: number;
  /** Lyric syllable text displayed at this note */
  text: string;
}

/** A single singer's track, containing all their notes in order. */
export interface UltraStarTrack {
  /** Display name of the singer (e.g., "Player 1" or the value from #DUETSINGERP1) */
  name: string;
  notes: UltraStarNote[];
}

/** Fully parsed representation of an UltraStar `.txt` file. */
export interface UltraStarSong {
  /** Raw key-value header map (keys uppercased, e.g., `BPM`, `TITLE`, `ARTIST`, `GAP`) */
  headers: Record<string, string>;
  /** @deprecated Use `tracks[0].notes` instead. Kept for backwards compatibility. */
  notes: UltraStarNote[];
  /** All singer tracks. Single-singer songs have exactly one track. */
  tracks: UltraStarTrack[];
  /** Beats per minute (parsed from `#BPM` header, comma-normalized, defaults to 120) */
  bpm: number;
  /** Timing gap in milliseconds before the first note (from `#GAP` header, defaults to 0) */
  gap: number;
}

/** A `B` line: from `beat` (in the file's own beats) on, the tempo is `bpm`. */
interface TempoChange {
  beat: number;
  bpm: number;
}

/** Keeps converted beats free of floating-point noise. */
const roundBeat = (beat: number) => Math.round(beat * 1e6) / 1e6;

/** A file beat as a beat at `headerBpm` that is reached after the same time. */
function toHeaderBeat(beat: number, changes: readonly TempoChange[], headerBpm: number): number {
  let from = 0;
  let scale = 1;
  let out = 0;
  for (const change of changes) {
    if (change.beat >= beat) break;
    out += (change.beat - from) * scale;
    from = change.beat;
    scale = headerBpm / change.bpm;
  }
  return roundBeat(out + (beat - from) * scale);
}

/** Moves every note onto the header-BPM grid. */
function applyTempoChanges(tracks: UltraStarTrack[], changes: TempoChange[], headerBpm: number) {
  changes.sort((a, b) => a.beat - b.beat);
  for (const track of tracks) {
    for (const note of track.notes) {
      const start = toHeaderBeat(note.start, changes, headerBpm);
      note.duration = roundBeat(
        toHeaderBeat(note.start + note.duration, changes, headerBpm) - start,
      );
      note.start = start;
    }
  }
}

/**
 * Parses the raw text content of an UltraStar `.txt` file into a structured `UltraStarSong`.
 *
 * Handles both single-singer and duet formats. Track switches (`P 1` / `P 2`) are
 * processed in order; tracks are lazily created if a `P N` marker appears. Notes after `P 3`
 * are added to both singers' tracks.
 *
 * European comma-decimal formats in BPM/GAP values are normalized before parsing.
 *
 * @param content - Raw UTF-8 string content of the `.txt` file.
 * @returns Fully structured `UltraStarSong` with headers, tracks, and derived BPM/GAP.
 */
export const parseUltraStarTxt = (content: string): UltraStarSong => {
  const lines = content.replace(/^\uFEFF/, '').split(/\r?\n/);
  const headers: Record<string, string> = {};

  // Track management
  const tracks: UltraStarTrack[] = [];
  /** Tracks the following lines belong to: one, or both singers' after `P 3`. */
  let current = [0];
  const commonLines = marksCommonLines(lines);
  let hasCommonLines = false;

  // We'll prepare 2 tracks by default if Duet tags are found,
  // but we can also just create them dynamically.
  // Let's create the first one.
  tracks.push({ name: 'Player 1', notes: [] });

  const changes: TempoChange[] = [];
  /** `#RELATIVE:YES`: beat at which each track's current phrase starts. */
  const offsets: number[] = [];
  const isRelative = () => headers['RELATIVE']?.toUpperCase() === 'YES';
  const offset = (track = current[0]) => (isRelative() ? (offsets[track] ?? 0) : 0);
  /** Adds a note to the current tracks, to each as an object of its own. */
  const addNote = (note: UltraStarNote) => {
    for (const track of current) {
      tracks[track].notes.push({ ...note, start: note.start + offset(track) });
    }
  };

  for (const line of lines) {
    if (line.startsWith('#')) {
      const separatorIndex = line.indexOf(':');
      if (separatorIndex > -1) {
        const key = line.substring(1, separatorIndex).trim().toUpperCase();
        const value = line.substring(separatorIndex + 1).trim();
        headers[key] = value;

        // Handle Duet Names
        if (key === 'DUETSINGERP1' || key === 'P1') {
          tracks[0].name = value;
        } else if (key === 'DUETSINGERP2' || key === 'P2') {
          // Ensure track 2 exists
          if (tracks.length < 2) {
            tracks.push({ name: value, notes: [] });
          } else {
            tracks[1].name = value;
          }
        }
      }
    } else if (line.startsWith('P')) {
      // START OF TRACK SWITCH: P 1 or P 2 or P1 or P2
      const singer = singerNumber(line);
      if (singer !== null) {
        const isCommon = singer === 3 && commonLines;
        current = isCommon ? [0, 1] : [singer - 1];
        hasCommonLines ||= isCommon;
        // Ensure the tracks exist
        while (tracks.length <= Math.max(...current)) {
          tracks.push({ name: `Player ${tracks.length + 1}`, notes: [] });
        }
      }
    } else if (
      line.startsWith(':') ||
      line.startsWith('*') ||
      line.startsWith('F') ||
      line.startsWith('R') ||
      line.startsWith('G')
    ) {
      // Basic note parsing: TYPE START LENGTH PITCH LYRICS
      const parts = line.split(' ');
      if (parts.length >= 4) {
        addNote({
          type: parts[0],
          start: parseInt(parts[1], 10),
          duration: parseInt(parts[2], 10),
          pitch: parseInt(parts[3], 10),
          text: parts.slice(4).join(' '),
        });
      }
    } else if (line.startsWith('-')) {
      // Line break: - START [END]
      const parts = line.split(' ');
      if (parts.length >= 2) {
        addNote({
          type: '-',
          start: parseInt(parts[1], 10),
          duration: 0,
          pitch: 0, // Ignored for breaks
          text: '',
        });
        if (isRelative()) {
          const [, first, second] = line.trim().split(/\s+/).map(Number);
          const shift = Number.isFinite(second) ? second : first;
          if (Number.isFinite(shift)) {
            for (const track of current) offsets[track] = offset(track) + shift;
          }
        }
      }
    } else if (line.startsWith('B')) {
      // Tempo change: B START BPM
      const [, start, tempo] = line.trim().split(/\s+/);
      const beat = parseFloat(start?.replace(',', '.')) + offset();
      const bpm = parseFloat(tempo?.replace(',', '.'));
      if (Number.isFinite(beat) && bpm > 0) changes.push({ beat: Math.max(0, beat), bpm });
    }
  }

  // Extract BPM and GAP with defaults
  // Replace comma with dot for float parsing just in case (e.g. European format)
  const bpmString = headers['BPM'] ? headers['BPM'].replace(',', '.') : '120';
  const bpm = parseFloat(bpmString) || 120;

  const gapString = headers['GAP'] ? headers['GAP'].replace(',', '.') : '0';
  const gap = parseFloat(gapString) || 0;

  if (hasCommonLines) for (const track of tracks) track.notes = inTimeOrder(track.notes);
  if (changes.length > 0) applyTempoChanges(tracks, changes, bpm);

  // Backward compatibility: Set generic notes to Track 1 (or all merged? usually apps just expect main melody)
  // Let's set it to Track 1 for now, as that's usually the main melody or melody + duet P1
  const notes = tracks.length > 0 ? tracks[0].notes : [];

  return { headers, tracks, notes, bpm, gap };
};
