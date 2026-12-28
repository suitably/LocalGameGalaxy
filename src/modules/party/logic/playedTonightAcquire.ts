/**
 * "Add to my library": the own server fetches a played song from its source
 * [ID: MOD-PARTY-PLAYED-ACQUIRE]
 */
import { companionRequest, jsonBody } from '../../../lib/companion/companionHttp';
import { CompanionRequestError, RELAYED_LIMIT_MS } from '../../../lib/companion/companionRequest';
import { getHelperToken, isHelperActive } from '../../../lib/companion/companionSettings';
import { getSongDownloadStatus, shortDownloadError } from '../../../lib/companion/songDownloadApi';
import {
  acquisitionOf,
  normalizeName,
  songId,
  type PlayedItem,
  type PlayedSong,
  type PlayedSource,
} from './playedTonight';

/** A server is paired: switched on (the default) and with the token pairing stores. */
export const hasPairedServer = (): boolean => isHelperActive() && getHelperToken() !== '';

/**
 * Another device in the room wrote the address. The server takes YouTube videos only (#2192), but
 * an older one fetches whatever it is given, also from hosts in the own network. So only YouTube
 * addresses are passed on.
 */
export function isFetchableVideoUrl(url: string): boolean {
  try {
    const { protocol, hostname } = new URL(url);
    return (
      (protocol === 'https:' || protocol === 'http:') &&
      /^((www|m|music)\.)?youtube\.com$|^youtu\.be$/.test(hostname)
    );
  } catch {
    return false;
  }
}

const usable = (source: PlayedSource): boolean =>
  source.type !== 'video-url' || isFetchableVideoUrl(source.url);

/** How the button for an item works: fetch a song, import a Workshop item, or no button. */
export type LibraryAction =
  { type: 'song'; song: PlayedSong } | { type: 'workshop'; workshopId: string } | null;

export function libraryActionOf(item: PlayedItem): LibraryAction {
  if (acquisitionOf(item) !== 'source') return null;
  if (item.type === 'song') return item.sources.some(usable) ? { type: 'song', song: item } : null;
  if (item.type !== 'tabletop') return null;
  const source = item.sources.find((s) => s.type === 'workshop');
  return source ? { type: 'workshop', workshopId: source.workshopId } : null;
}

async function searchUsdbId(artist: string, title: string): Promise<string | null> {
  const query = new URLSearchParams({ artist, title });
  const data = await companionRequest<{
    songs?: { usdbId: string; artist: string; title: string }[];
  }>(`/api/usdb/search?${query}`, { timeoutMs: RELAYED_LIMIT_MS });
  const hit = data.songs?.find(
    (s) =>
      normalizeName(s.artist) === normalizeName(artist) &&
      normalizeName(s.title) === normalizeName(title),
  );
  return hit?.usdbId ?? null;
}

/** The download job body for one source; null when the source leads nowhere. */
async function jobFor(song: PlayedSong, source: PlayedSource) {
  const base = { artist: song.artist, title: song.title, videoMode: 'stream' };
  if (source.type === 'usdb') return { ...base, usdbId: source.usdbId };
  if (source.type === 'video-url') return { ...base, youtubeUrl: source.url };
  if (source.type !== 'usdb-search') return null;
  const usdbId = await searchUsdbId(source.artist, source.title);
  return usdbId ? { ...base, usdbId } : null;
}

/** No source led to the song; `reason` is the server's own words when it gave any. */
export class PlayedDownloadError extends Error {
  readonly reason?: string;

  constructor(reason?: string) {
    super(reason || 'download failed');
    this.reason = reason || undefined;
  }
}

const POLL_MS = 2000;
/** So many polls in a row without an answer, and the server counts as gone; a restart is shorter. */
const MAX_UNANSWERED = 20;

/** `unknown`: the server forgot the job (cancelled, or cleared from the list) or is gone. */
type JobEnd = { end: 'done' } | { end: 'unknown' } | { end: 'error'; error: string | null };

/** Follows a queued job until it ends. */
async function jobEnd(jobId: string): Promise<JobEnd> {
  let unanswered = 0;
  while (unanswered < MAX_UNANSWERED) {
    try {
      const { status, error } = await getSongDownloadStatus(jobId);
      if (status === 'done') return { end: 'done' };
      if (status === 'error') return { end: 'error', error };
      unanswered = 0;
    } catch (e) {
      if (e instanceof CompanionRequestError && e.status === 404 && e.reason)
        return { end: 'unknown' };
      unanswered += 1;
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
  return { end: 'unknown' };
}

/**
 * Lets the own server download the song and waits for the end, trying the sources best first.
 * Throws a `PlayedDownloadError` when none works. A job whose end stays unknown ends the attempt:
 * somebody cancelled it, or it may still run, so another source could fetch the song twice.
 */
export async function downloadPlayedSong(song: PlayedSong): Promise<void> {
  let reason: string | undefined;
  const triedUsdbIds = new Set<string>();
  for (const source of song.sources.filter(usable)) {
    let jobId: string | undefined;
    try {
      const job = await jobFor(song, source);
      if (!job) continue;
      if ('usdbId' in job) {
        // the search mostly finds the song of the exact id again
        if (triedUsdbIds.has(job.usdbId)) continue;
        triedUsdbIds.add(job.usdbId);
      }
      const { jobIds } = await companionRequest<{ jobIds: string[] }>(
        '/api/usdb/download',
        jsonBody('POST', [job]),
      );
      jobId = jobIds?.[0];
    } catch (e) {
      reason = e instanceof CompanionRequestError ? e.reason : undefined;
    }
    if (!jobId) continue;
    const result = await jobEnd(jobId);
    if (result.end === 'done') return;
    if (result.end === 'unknown') {
      if ((await ownSongIds()).has(song.id)) return;
      throw new PlayedDownloadError();
    }
    reason = shortDownloadError(result.error);
  }
  throw new PlayedDownloadError(reason);
}

/** Ids of the songs the own server already has; empty when it cannot be asked. */
export async function ownSongIds(): Promise<Set<string>> {
  try {
    const songs =
      await companionRequest<{ artist: string; title: string }[]>('/api/songs?all=1&txt=0');
    return new Set(songs.map((s) => songId(s.artist ?? '', s.title ?? '')));
  } catch {
    return new Set();
  }
}
