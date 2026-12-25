import { melodiqFetchDirect } from '../api/melodiqFetch';
import { type Song, type SongMeta } from '../db';
import {
  cachedPhoneThumbnail,
  needsPhoneThumbnail,
  phoneCoverOf,
  phoneThumbnailFromUrl,
} from '../logic/phoneCover';
import {
  CompanionRequestError,
  type CompanionRequestInit,
} from '../../../lib/companion/companionRequest';
import { isHelperActive } from '../../../lib/companion/companionSettings';

/** The part of the host manager this handler uses. */
interface ApiResponseSink {
  sendToPeer(peerId: string, data: unknown): void;
}

/** An `api_request` message from a phone. */
interface HostApiRequestData {
  type?: string;
  path?: string;
  options?: CompanionRequestInit;
  reqId?: unknown;
}

interface HostApiRequestOptions {
  manager: ApiResponseSink;
  peerId: string;
  data: HostApiRequestData;
  songs: SongMeta[];
  getSongById: (id: string) => Promise<Song | undefined>;
}

export async function handleHostApiRequest({
  manager,
  peerId,
  data,
  songs,
  getSongById,
}: HostApiRequestOptions): Promise<void> {
  try {
    let resData: unknown;
    const path = String(data.path || '');
    const isSongList =
      path === '/api/songs' || path === '/api/songs/' || path.startsWith('/api/songs?');

    if (isSongList) {
      if (songs && songs.length > 0) {
        resData = songs.map((s) => {
          const coverToSend = phoneCoverOf(s);
          const thumb = coverToSend ? cachedPhoneThumbnail(coverToSend) : undefined;

          return {
            id: s.id,
            source: s.source,
            title: s.title,
            artist: s.artist,
            bpm: (s as unknown as { bpm?: number }).bpm,
            duration: s.duration,
            year: s.year,
            genre: s.genre,
            language: s.language,
            edition: s.edition,
            album: s.album,
            hasCover: s.hasCover ?? Boolean(coverToSend || s.cover || s.coverThumbnail),
            hasVideo: s.hasVideo ?? Boolean(s.video),
            hasSeparation: s.hasSeparation,
            cover: thumb ?? coverToSend,
            coverThumbnail: typeof s.coverThumbnail === 'string' ? s.coverThumbnail : undefined,
            video: typeof s.video === 'string' ? s.video : undefined,
          };
        });
      } else if (isHelperActive()) {
        try {
          resData = await melodiqFetchDirect(data.path as string, data.options);
        } catch {
          resData = [];
        }
      } else {
        resData = [];
      }
    } else if (path.startsWith('/api/songs/') && path !== '/api/songs/refresh') {
      let songId = path.substring(11);
      try {
        songId = decodeURIComponent(songId);
      } catch {
        /* ignore */
      }
      if (songId) {
        const fullSong = await getSongById(songId);
        if (fullSong) {
          // The now-playing song: a companion cover URL becomes a data: thumbnail (#1025)
          let coverToSend = phoneCoverOf(fullSong);
          if (coverToSend && needsPhoneThumbnail(fullSong)) {
            coverToSend = (await phoneThumbnailFromUrl(coverToSend)) ?? coverToSend;
          }

          resData = {
            id: fullSong.id,
            source: fullSong.source,
            title: fullSong.title,
            artist: fullSong.artist,
            bpm: fullSong.bpm,
            gap: fullSong.gap,
            year: fullSong.year,
            genre: fullSong.genre,
            language: fullSong.language,
            edition: fullSong.edition,
            album: fullSong.album,
            duration: fullSong.duration,
            hasCover:
              fullSong.hasCover ??
              Boolean(coverToSend || fullSong.cover || fullSong.coverThumbnail),
            hasVideo: fullSong.hasVideo ?? Boolean(fullSong.video),
            hasSeparation: fullSong.hasSeparation,
            video: typeof fullSong.video === 'string' ? fullSong.video : undefined,
            cover: coverToSend,
            coverThumbnail: fullSong.coverThumbnail,
            txtContent: fullSong.txtContent,
          };
        }
      }
    }

    if (!resData && isHelperActive()) {
      try {
        resData = await melodiqFetchDirect(data.path as string, data.options);
      } catch (e) {
        if (isSongList) resData = [];
        else throw e;
      }
    }

    // Strip heavy fields from /api/songs to keep payload manageable
    if (isSongList && Array.isArray(resData)) {
      resData = resData.map((s: Record<string, unknown>) => {
        const rest = { ...s };
        delete rest.txtContent;
        return rest;
      });
    }

    const jsonStr = JSON.stringify({
      type: 'api_response',
      reqId: data.reqId,
      status: 200,
      data: resData,
    });

    const chunkSize = 16000;
    const totalChunks = Math.ceil(jsonStr.length / chunkSize);
    for (let i = 0; i < totalChunks; i++) {
      manager.sendToPeer(peerId, {
        type: 'api_response_chunk',
        reqId: data.reqId,
        chunk: jsonStr.substring(i * chunkSize, (i + 1) * chunkSize),
        index: i,
        total: totalChunks,
      });
    }
  } catch (error: unknown) {
    console.error('[Host] API Request Error:', error);
    // The server's answer as it was: without a reason there is no `error` (phoneHostLink.ts)
    const failure =
      error instanceof CompanionRequestError
        ? { status: error.status, error: error.reason }
        : { status: 500, error: (error as Error).message || 'Host API Request Failed' };
    const errorPayload = { type: 'api_response', reqId: data.reqId, ...failure };
    const errorStr = JSON.stringify(errorPayload);
    manager.sendToPeer(peerId, {
      type: 'api_response_chunk',
      reqId: data.reqId,
      chunk: errorStr,
      index: 0,
      total: 1,
    });
  }
}
