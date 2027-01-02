/**
 * Duet lines both singers sing together: `P 3` in an UltraStar `.txt` (#2686).
 *
 * UltraStar Deluxe up to 2020.4.0 read `P 3` as "singer 1 and singer 2" (`TSong.LoadSong` in
 * `src/base/USong.pas`); newer versions reject it. A file that names a third singer or marks a
 * fourth one counts its singers instead.
 */
import type { UltraStarNote } from './ultrastar';

/** Singer number of a `P 1` / `P1` line, null for every other line. */
export function singerNumber(line: string): number | null {
  const number = Number(/^P\s*(\d+)/.exec(line)?.[1] ?? 0);
  return number > 0 ? number : null;
}

const NAMES_THIRD_SINGER = /^#\s*(?:DUETSINGER)?P3\s*:\s*\S/i;

/** Whether `P 3` in this file marks the lines of both singers, not those of a third one. */
export const marksCommonLines = (lines: readonly string[]): boolean =>
  !lines.some((line) => NAMES_THIRD_SINGER.test(line) || (singerNumber(line) ?? 0) > 3);

/**
 * A singer's notes in time order. Common lines may stand in a block after those of both singers;
 * merged in, they stay lines of their own, also where the block's last line has no line break.
 */
export function inTimeOrder(notes: UltraStarNote[]): UltraStarNote[] {
  let block = 0;
  let last = -Infinity;
  const placed = notes.map((note) => {
    if (note.type !== '-') {
      if (note.start < last) block++;
      last = note.start;
    }
    return { note, block };
  });
  if (block === 0) return notes;

  const sung = (note: UltraStarNote) => Number(note.type !== '-');
  placed.sort((a, b) => a.note.start - b.note.start || sung(a.note) - sung(b.note));
  return placed.flatMap(({ note, block }, i) => {
    const before = placed[i - 1];
    const joins = before && sung(before.note) && sung(note) && before.block !== block;
    return joins
      ? [{ type: '-', start: note.start, duration: 0, pitch: 0, text: '' }, note]
      : [note];
  });
}
