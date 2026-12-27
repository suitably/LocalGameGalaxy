import { melodiqFetchDirect } from '../api/melodiqFetch';
import { type Song, type SongMeta } from '../db';
import type { ClientRole } from '../types';
import { makePhoneCover, readyPhoneCover } from '../logic/phoneCover';
import { withoutCompanionKeys } from '../logic/phoneSafeData';
import { CompanionRequestError } from '../../../lib/companion/companionRequest';
import { PHONE_REQUEST_REFUSED, phoneApiRequest } from '../logic/phoneApiPolicy';
import { isHelperActive } from '../../../lib/companion/companionSettings';
import { isDeviceSongHost } from '../../../lib/deviceSongs';

/** The part of the host manager this handler uses. */
interface ApiResponseSink {
  sendToPeer(peerId: string, data: unknown): void;
}

/** An `api_request` message from a phone; nothing in it is checked yet. */
interface HostApiRequestData {
  type?: string;
  path?: unknown;
  options?: unknown;
  reqId?: unknown;
}

interface HostApiRequestOptions {
  manager: ApiResponseSink;
  peerId: string;
  /** The phone's role on this host, never one it claims. */
  role: ClientRole;
  data: HostApiRequestData;
  songs: SongMeta[];
  getSongById: (id: string) => Promise<Song | undefined>;
}

/** A server, or the Android app in its place, can answer what the page itself does not know. */
const hasSongBackend = () => isHelperActive() || isDeviceSongHost();

export async function handleHostApiRequest({
  manager,
  peerId,
  role,
  data,
  songs,
  getSongById,
}: HostApiRequestOptions): Promise<void> {
  try {
    let resData: unknown;
    const request = phoneApiRequest(role, data.path, data.options);
    if (!request) throw new CompanionRequestError(403, PHONE_REQUEST_REFUSED);
    const { isSongList, songId, coverOnly } = request;

    if (coverOnly) {
      const song = songs.find((s) => s.id === songId);
      resData = { cover: (song && (await makePhoneCover(song))) ?? null };
    } else if (isSongList) {
      if (songs && songs.length > 0) {
        resData = songs.map((s) => {
          const coverToSend = readyPhoneCover(s);

          return {
            id: s.id,
            source: s.source,
            title: s.title,
            artist: s.artist,
            bpm: s.bpm,
            duration: s.duration,
            year: s.year,
            genre: s.genre,
            language: s.language,
            edition: s.edition,
            album: s.album,
            hasCover: s.hasCover ?? Boolean(coverToSend || s.cover || s.coverThumbnail),
            hasVideo: s.hasVideo ?? Boolean(s.video),
            hasSeparation: s.hasSeparation,
            cover: coverToSend,
            coverThumbnail: typeof s.coverThumbnail === 'string' ? s.coverThumbnail : undefined,
            video: typeof s.video === 'string' ? s.video : undefined,
          };
        });
      } else if (hasSongBackend()) {
        try {
          resData = await melodiqFetchDirect(request.path, request.options);
        } catch {
          resData = [];
        }
      } else {
        resData = [];
      }
    } else if (songId) {
      const fullSong = await getSongById(songId);
      if (fullSong) {
        // The now-playing song: a companion cover URL becomes a data: thumbnail (#1025)
        const coverToSend = await makePhoneCover(fullSong);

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
            fullSong.hasCover ?? Boolean(coverToSend || fullSong.cover || fullSong.coverThumbnail),
          hasVideo: fullSong.hasVideo ?? Boolean(fullSong.video),
          hasSeparation: fullSong.hasSeparation,
          video: typeof fullSong.video === 'string' ? fullSong.video : undefined,
          cover: coverToSend,
          coverThumbnail: fullSong.coverThumbnail,
          txtContent: fullSong.txtContent,
        };
      }
    }

    if (!resData && hasSongBackend()) {
      try {
        resData = await melodiqFetchDirect(request.path, request.options);
      } catch (e) {
        if (isSongList) resData = [];
        else throw e;
      }
    }

    // Strip heavy fields from /api/songs to keep payload manageable
    if (isSongList && Array.isArray(resData)) {
      resData = resData.map((s: Record<string, unknown>) => {
        // The server's own list says this only with the media URLs, which are dropped below
        const rest: Record<string, unknown> = {
          ...s,
          hasCover: s.hasCover ?? Boolean(s.cover),
          hasVideo: s.hasVideo ?? Boolean(s.video),
        };
        delete rest.txtContent;
        return rest;
      });
    }

    const jsonStr = JSON.stringify({
      type: 'api_response',
      reqId: data.reqId,
      status: 200,
      // Whatever the answer is made of: the host's key stays here (#1735)
      data: withoutCompanionKeys(resData),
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
