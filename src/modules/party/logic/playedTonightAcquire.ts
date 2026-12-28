/**
 * "Add to my library": the own server fetches a played song from its source
 * [ID: MOD-PARTY-PLAYED-ACQUIRE]
 */
import { companionRequest, jsonBody } from '../../../lib/companion/companionHttp';
import { RELAYED_LIMIT_MS } from '../../../lib/companion/companionRequest';
import { getHelperToken, isHelperActive } from '../../../lib/companion/companionSettings';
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

/** Queues the download on the own server, trying the sources best first; throws when none works. */
export async function downloadPlayedSong(song: PlayedSong): Promise<void> {
  let failure: unknown = new Error('no source');
  for (const source of song.sources.filter(usable)) {
    try {
      const job = await jobFor(song, source);
      if (!job) continue;
      const { jobIds } = await companionRequest<{ jobIds: string[] }>(
        '/api/usdb/download',
        jsonBody('POST', [job]),
      );
      if (jobIds?.[0]) return;
    } catch (e) {
      failure = e;
    }
  }
  throw failure;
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
