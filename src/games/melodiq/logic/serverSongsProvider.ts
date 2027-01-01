import { type SongMeta, type Song, type SongOrigin } from '../db';
import { withoutRemoteSongs } from './remoteLibrary';
import { melodiqFetch } from '../api/melodiqFetch';
import { withHelperToken } from '../gameplay/logic/mediaUrls';
import { getYouTubeVideoId } from '../../../modules/youtube';
import { storage, STORAGE_KEYS } from '../../../lib/storage';
import type { SongScore } from '../../../lib/companion/songScoresApi';
import { isSingableServerSong } from './scoreVocals';
import { parseSeparationFailure } from './separationFailure';
import { isHelperActive } from '../../../lib/companion/companionSettings';
import { CompanionRequestError } from '../../../lib/companion/companionRequest';

export interface HelperConfig {
  url: string;
  token: string;
  enabled: boolean;
}

/** The server notes the page a download took audio and video from in the song's `source`. */
const isOneDownload = (rawSource: unknown): boolean =>
  Boolean((rawSource as { youtubeUrl?: unknown } | null | undefined)?.youtubeUrl);

export const getHelperConfig = (): HelperConfig => ({
  url: storage.get(STORAGE_KEYS.HELPER_URL, 'http://localhost:3000'),
  token: storage.get(STORAGE_KEYS.HELPER_TOKEN, ''),
  enabled: isHelperActive(),
});

/** USDB number of a server song: in its download `source` (a string there), or on a passed-on entry. */
function usdbIdOf(s: Record<string, unknown>): number | undefined {
  const source = s.source as { usdbId?: unknown } | string | null | undefined;
  const raw = (typeof source === 'object' ? source?.usdbId : undefined) ?? s.usdbId;
  return Number(raw) || undefined;
}

/**
 * Processes raw server song entries into normalized SongMeta array.
 */
export function processServerSongs(
  rawSongs: Record<string, unknown>[],
  helperUrl: string,
  token: string,
  txtCache?: Map<string, string>,
): SongMeta[] {
  const cleanHelperUrl = helperUrl.replace(/\/$/, '');

  return rawSongs.map((s: Record<string, unknown>) => {
    const id = String(s.id || '');
    const txtContent = typeof s.txtContent === 'string' ? s.txtContent : undefined;
    if (id && txtContent && txtCache) {
      txtCache.set(id, txtContent);
    }

    const processUrl = (url?: unknown): string | undefined => {
      if (typeof url === 'string') {
        if (url.startsWith('data:')) {
          return url;
        }
        if (url.includes('/media') && url.includes('path=http')) {
          try {
            const parsed = new URL(url, window.location.origin);
            const rawPath = parsed.searchParams.get('path');
            if (rawPath && (rawPath.startsWith('http://') || rawPath.startsWith('https://'))) {
              return rawPath;
            }
          } catch {
            // ignore URL parse errors
          }
        }
        if (url.startsWith('/media')) {
          return withHelperToken(`${cleanHelperUrl}${url}`, token);
        }
        return url.startsWith(cleanHelperUrl) ? withHelperToken(url, token) : url;
      }
      return undefined;
    };

    const rawVideo = s.video;
    const ytId = typeof rawVideo === 'string' ? getYouTubeVideoId(rawVideo) : null;
    const videoStr = ytId ? `https://www.youtube.com/watch?v=${ytId}` : processUrl(rawVideo);

    let parsedDuration: number | undefined;
    if (typeof s.duration === 'number' && Number.isFinite(s.duration) && s.duration > 0) {
      parsedDuration = s.duration;
    } else if (typeof s.duration === 'string' && s.duration.trim() !== '') {
      const parsed = Number(s.duration);
      if (Number.isFinite(parsed) && parsed > 0) {
        parsedDuration = parsed;
      }
    }

    const rawYear = s.year ?? s.date;
    const year =
      (typeof rawYear === 'string' || typeof rawYear === 'number') && String(rawYear).trim() !== ''
        ? String(rawYear).trim()
        : undefined;

    const rawCover =
      typeof s.cover === 'string' && s.cover
        ? s.cover
        : typeof s.coverThumbnail === 'string'
          ? s.coverThumbnail
          : undefined;
    const coverUrl = processUrl(rawCover);
    const coverThumbnail =
      typeof s.coverThumbnail === 'string' && s.coverThumbnail.startsWith('data:')
        ? s.coverThumbnail
        : undefined;

    return {
      id,
      source: 'server',
      title: String(s.title || ''),
      artist: String(s.artist || ''),
      bpm: typeof s.bpm === 'number' ? s.bpm : undefined,
      year,
      language: typeof s.language === 'string' ? s.language : undefined,
      genre: typeof s.genre === 'string' ? s.genre : undefined,
      cover: coverUrl,
      coverThumbnail,
      video: videoStr,
      audio: processUrl(s.audio),
      originalAudio: processUrl(s.originalAudio),
      instrumentalAudio: processUrl(s.instrumentalAudio),
      vocalsAudio: processUrl(s.vocalsAudio),
      hasSeparation:
        typeof s.hasSeparation === 'boolean'
          ? s.hasSeparation
          : Boolean(s.vocalsAudio || (txtContent && txtContent.includes('#VOCALS:'))),
      separationFailure: parseSeparationFailure(s.separationFailure),
      duration: parsedDuration,
      edition: typeof s.edition === 'string' ? s.edition : undefined,
      album: typeof s.album === 'string' ? s.album : undefined,
      isOneDownload: isOneDownload(s.source) || s.isOneDownload === true || undefined,
      hasCover: typeof s.hasCover === 'boolean' ? s.hasCover : Boolean(coverUrl || coverThumbnail),
      hasVideo: typeof s.hasVideo === 'boolean' ? s.hasVideo : Boolean(rawVideo || ytId),
      usdbId: usdbIdOf(s),
      txtPath: typeof s.txtPath === 'string' ? s.txtPath : undefined,
      scores: Array.isArray(s.scores) ? (s.scores as SongScore[]) : undefined,
      origin: (s.origin as SongOrigin | undefined) || undefined,
    };
  });
}

const CACHE_NAME = 'melodiq-api-cache';

/**
 * Loads cached server songs from the Cache API for instant UI rendering.
 */
export async function loadCachedServerSongs(
  helperUrl: string,
): Promise<Record<string, unknown>[] | null> {
  try {
    if (!('caches' in window)) return null;
    const cache = await caches.open(CACHE_NAME);
    const requestUrl = `${helperUrl.replace(/\/$/, '')}/api/songs`;
    const cachedRes = await cache.match(requestUrl);
    if (cachedRes) {
      const data = await cachedRes.json();
      if (Array.isArray(data) && data.length > 0) {
        return data;
      }
    }
  } catch (e) {
    console.warn('[ServerSongsProvider] Cache API read failed:', e);
  }
  return null;
}

/**
 * Saves fresh server songs into Cache API.
 */
export async function saveServerSongsToCache(helperUrl: string, songs: unknown[]): Promise<void> {
  try {
    if (!('caches' in window)) return;
    const cache = await caches.open(CACHE_NAME);
    const requestUrl = `${helperUrl.replace(/\/$/, '')}/api/songs`;
    await cache.put(requestUrl, new Response(JSON.stringify(withoutRemoteSongs(songs))));
  } catch {
    // ignore cache write error
  }
}

const hasSongId = (song: unknown): song is Record<string, unknown> =>
  typeof song === 'object' && song !== null && 'id' in song;

/**
 * Fetches fresh songs list from server: karaoke songs and, since #604, songs with sheet music only
 * (`?all=1`; folders with neither are left out). Without `.txt` texts (`txt=0`, #1446), which
 * `fetchServerSongDetails` brings for the one song that is opened.
 */
export async function fetchServerSongs(): Promise<Record<string, unknown>[]> {
  const data = await melodiqFetch('/api/songs?all=1&txt=0&remote=1');
  // Anything else is no song list; taken as an empty one it would replace the stored list
  if (!Array.isArray(data)) throw new Error('Unexpected song list from the server');
  return data.filter(hasSongId).filter(isSingableServerSong);
}

/**
 * How long a picked song waits for its details. A sleeping disk or a busy server needs seconds; a
 * server that hangs must not hold the pick for ever (#2209).
 */
export const SONG_DETAILS_TIMEOUT_MS = 10_000;

/**
 * Fetches full song detail (including txtContent) by id from server; undefined when it has none.
 * Rejects when no answer came (in time) or the server failed: that says nothing about the song.
 */
export async function fetchServerSongDetails(id: string): Promise<Song | undefined> {
  try {
    const res = await melodiqFetch<Record<string, unknown> | null>(`/api/songs/${id}`, {
      timeoutMs: SONG_DETAILS_TIMEOUT_MS,
    });
    if (res) {
      const ytId = typeof res.video === 'string' ? getYouTubeVideoId(res.video) : null;
      const finalVideo = ytId ? `https://www.youtube.com/watch?v=${ytId}` : res.video;
      return {
        ...res,
        source: 'server',
        isOneDownload: isOneDownload(res.source),
        video: finalVideo,
      } as unknown as Song;
    }
  } catch (e) {
    if (!(e instanceof CompanionRequestError && e.status === 404)) throw e;
  }
  return undefined;
}
