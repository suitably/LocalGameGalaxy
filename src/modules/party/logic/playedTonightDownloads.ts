/**
 * The downloads "Add to my library" started on this device [ID: MOD-PARTY-PLAYED-DOWNLOADS]
 *
 * They go on, with the next source too, while the lobby is closed for a game: a download takes
 * longer than a look at the list. A reload of the app forgets them.
 */
import type { PlayedSong } from './playedTonight';
import { downloadPlayedSong, PlayedDownloadError } from './playedTonightAcquire';

export type PlayedDownload =
  | { state: 'running' }
  | { state: 'done' }
  /** `reason`: the server's own words, when it gave any. */
  | { state: 'failed'; reason?: string };

let downloads: Readonly<Record<string, PlayedDownload>> = {};
const listeners = new Set<() => void>();

function put(id: string, download: PlayedDownload): void {
  downloads = { ...downloads, [id]: download };
  listeners.forEach((listener) => listener());
}

/** By the id of the played item. */
export const playedDownloads = (): Readonly<Record<string, PlayedDownload>> => downloads;

export function subscribePlayedDownloads(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Downloads a song unless that is under way already; the outcome is in `playedDownloads`. */
export async function startPlayedDownload(song: PlayedSong): Promise<void> {
  if (downloads[song.id]?.state === 'running') return;
  put(song.id, { state: 'running' });
  try {
    await downloadPlayedSong(song);
    put(song.id, { state: 'done' });
  } catch (e) {
    put(song.id, {
      state: 'failed',
      reason: e instanceof PlayedDownloadError ? e.reason : undefined,
    });
  }
}
