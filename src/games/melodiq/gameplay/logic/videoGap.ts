/**
 * Offset between a song and its background video [ID: LOGIC-MELODIQ-VIDEO-GAP]
 *
 * `#VIDEOGAP` (seconds): the video position that belongs to the start of the audio. Positive skips
 * the video's intro; negative means the video starts that much after the song.
 */
import type { Song } from '../../db';

/** The offset to play the song's video with; 0 without a usable header. */
export function videoGapOf(
  headers: Record<string, string> | undefined,
  song: Pick<Song, 'isOneDownload'>,
): number {
  // Audio and video of one page belong together; the header is about the video the `.txt` came with
  if (song.isOneDownload) return 0;
  const gap = Number(headers?.VIDEOGAP?.trim().replace(',', '.'));
  return Number.isFinite(gap) ? gap : 0;
}

/** Video position for a song position; negative while the video has not started yet. */
export const videoTimeAt = (songTimeSec: number, videoGapSec: number): number =>
  songTimeSec + videoGapSec;

/** Where the video element stands at that song position: before its start it waits at 0. */
export const videoSeekTarget = (songTimeSec: number, videoGapSec: number): number =>
  Math.max(0, videoTimeAt(songTimeSec, videoGapSec));
