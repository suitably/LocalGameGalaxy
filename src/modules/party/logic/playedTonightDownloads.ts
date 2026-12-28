/**
 * The downloads "Add to my library" started on this device [ID: MOD-PARTY-PLAYED-DOWNLOADS]
 *
 * They go on, with the next source too, while the lobby is closed for a game: a download takes
 * longer than a look at the list. A reload of the app forgets them. They belong to the server they
 * were started on: after a change to another one, its library says nothing about them.
 */
import { getHelperBaseUrl } from '../../../lib/companion/companionSettings';
import type { PlayedSong } from './playedTonight';
import { downloadPlayedSong, PlayedDownloadError } from './playedTonightAcquire';

type PlayedDownload =
  | { state: 'running' }
  | { state: 'done' }
  /** `reason`: the server's own words, when it gave any. */
  | { state: 'failed'; reason?: string };

type Downloads = Readonly<Record<string, PlayedDownload>>;

const NONE: Downloads = {};
let downloads = NONE;
/** The address of the server `downloads` belongs to. */
let server = '';
const listeners = new Set<() => void>();

function put(id: string, download: PlayedDownload): void {
  downloads = { ...downloads, [id]: download };
  listeners.forEach((listener) => listener());
}

/** Those on the current server, by the id of the played item. */
export const playedDownloads = (): Downloads => (server === getHelperBaseUrl() ? downloads : NONE);

export function subscribePlayedDownloads(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Downloads a song unless that is under way already; the outcome is in `playedDownloads`. */
export async function startPlayedDownload(song: PlayedSong): Promise<void> {
  const startedOn = getHelperBaseUrl();
  if (server !== startedOn) {
    server = startedOn;
    downloads = NONE;
  }
  if (downloads[song.id]?.state === 'running') return;
  put(song.id, { state: 'running' });
  const end = await downloadPlayedSong(song).then(
    (): PlayedDownload => ({ state: 'done' }),
    (e: unknown): PlayedDownload => ({
      state: 'failed',
      reason: e instanceof PlayedDownloadError ? e.reason : undefined,
    }),
  );
  if (server === startedOn) put(song.id, end);
}
