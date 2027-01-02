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

/** Whether the file has `P 3` lines and they are those of both singers, not of a third one. */
export function marksCommonLines(lines: readonly string[]): boolean {
  const singers = lines.map(singerNumber);
  return (
    singers.includes(3) &&
    !singers.some((singer) => singer !== null && singer > 3) &&
    !lines.some((line) => NAMES_THIRD_SINGER.test(line))
  );
}

const lineBreak = (start: number): UltraStarNote => ({
  type: '-',
  start,
  duration: 0,
  pitch: 0,
  text: '',
});

/**
 * Ends the lyric line before a `P` marker: the last line of a singer's block has no `-` of its own,
 * and the next block would continue it. Without a beat: `inTimeOrder` puts it at the next line.
 */
export const openLineEnd = (): UltraStarNote => lineBreak(Infinity);

/**
 * A singer's notes in time order. Common lines may stand in a block after those of both singers.
 * Every note stays in its own lyric line: a `-` follows the line it ends, never by its beat alone,
 * which may lie far into the pause where lines of another block are sung.
 */
export function inTimeOrder(notes: readonly UltraStarNote[]): UltraStarNote[] {
  const ends: number[] = [];
  const sung: { note: UltraStarNote; line: number }[] = [];
  for (const note of notes) {
    if (note.type !== '-') sung.push({ note, line: ends.length });
    else if (sung[sung.length - 1]?.line === ends.length) ends.push(note.start);
  }
  sung.sort((a, b) => a.note.start - b.note.start);

  return sung.flatMap(({ note, line }, i) => {
    const next = sung[i + 1];
    if (next?.line === line) return [note];
    const end = Math.min(ends[line] ?? Infinity, next?.note.start ?? Infinity);
    return end === Infinity ? [note] : [note, lineBreak(end)];
  });
}
