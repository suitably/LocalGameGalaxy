import type { Song } from '../../../core/types';
import { openJobFor } from '../process/jobs';
import { localRecording, stemsOf } from '../process/recording';
// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { getSongCache } from '../../../plugins/melodiq/services/scanner';
import { findSongById } from '../../../plugins/melodiq/services/songIds';
import { needsSeparation, unqueued, type AutoItem } from './logic';

/** What the queue reads of this server's library. */

export const songById = (songId: string): Song | null =>
  findSongById(getSongCache(), songId) ?? null;

export const hasStems = (song: Song): boolean => stemsOf(song) !== null;

/** A separation of this song waits or runs on this server itself. */
export const separatingHere = (song: Song): boolean => openJobFor(song) !== undefined;

async function lacksStems(song: Song): Promise<boolean> {
  const hasText = !!song.txtPath;
  const stems = hasStems(song);
  // the recording is read from the `.txt`: only for songs it can matter for
  const hasRecording = hasText && !stems && (await localRecording(song)) !== null;
  return needsSeparation({ hasText, hasStems: stems, hasRecording });
}

/** The songs of the library that need separation and that the queue neither holds nor left out. */
export async function backlog(items: AutoItem[], excluded: string[]): Promise<Song[]> {
  const found: Song[] = [];
  for (const song of unqueued(getSongCache(), items, excluded)) {
    if (await lacksStems(song)) found.push(song);
  }
  return found;
}
