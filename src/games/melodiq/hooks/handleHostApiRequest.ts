import { melodiqFetchDirect } from '../api/melodiqFetch';
import { type Song, type SongMeta } from '../db';
import type { ClientRole } from '../types';
import { sendApiResponse, type ApiResponseSink } from '../logic/apiResponseSender';
import { listedPhoneCover, makePhoneCover } from '../logic/phoneCover';
import { withoutCompanionKeys } from '../logic/phoneSafeData';
import { CompanionRequestError } from '../../../lib/companion/companionRequest';
import { PHONE_REQUEST_REFUSED, phoneApiRequest } from '../logic/phoneApiPolicy';
import { allSongPages } from '../../../lib/companion/songPages';
import { hasSongBackend } from '../../../lib/deviceSongs';

/** The error a phone gets for a request only a server could answer, from a host without one. */
const NO_SERVER = 'No server on the host';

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
        resData = songs.map((s) => ({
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
          hasCover: s.hasCover ?? Boolean(s.cover || s.coverThumbnail),
          hasVideo: s.hasVideo ?? Boolean(s.video),
          hasSeparation: s.hasSeparation,
          cover: listedPhoneCover(s),
          video: typeof s.video === 'string' ? s.video : undefined,
        }));
      } else if (hasSongBackend()) {
        try {
          resData = await allSongPages(request.path, (path) =>
            melodiqFetchDirect(path, request.options),
          );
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

    if (!resData) {
      // An empty answer would look like a song deleted or a playlist created
      if (!hasSongBackend()) throw new CompanionRequestError(503, NO_SERVER);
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

    // Whatever the answer is made of: the host's key stays here (#1735)
    const answer = { status: 200, data: withoutCompanionKeys(resData) };
    await sendApiResponse(manager, peerId, data.reqId, answer);
  } catch (error: unknown) {
    console.error('[Host] API Request Error:', error);
    // The server's answer as it was: without a reason there is no `error` (phoneHostLink.ts)
    const failure =
      error instanceof CompanionRequestError
        ? { status: error.status, error: error.reason }
        : { status: 500, error: (error as Error).message || 'Host API Request Failed' };
    await sendApiResponse(manager, peerId, data.reqId, failure);
  }
}
