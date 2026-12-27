import fs from 'node:fs';
import path from 'node:path';
import { serverConfig } from '../../../config';
import type { DownloadJob } from '../../../core/types';
import type { NewMedia } from './downloadMedia';
import { dropReplacedStems } from './replacedStems';
import { keptAudioFile } from './songAudio';
import { updateSongTxt } from './songTxtFile';
import {
  buildMinimalTxt,
  hasNotes,
  hasSongHeaders,
  headerValue,
  rewriteMediaHeaders,
  setHeaders,
  videoHeader,
} from './ultrastarTxt';
import { getUsdbCookie, fetchUsdbTxt } from './usdb';

/** The karaoke `.txt` of a download job: fetched at its start, written at its end [ID: SERVER-MELODIQ-DOWNLOAD-TXT] */

const errorMessage = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/** Existing local .txt with notes, else the USDB file (one re-login retry), else null. */
export async function resolveLyricsTxt(job: DownloadJob, txtPath: string): Promise<string | null> {
  let txtContent: string | null = null;

  if (fs.existsSync(txtPath)) {
    try {
      const existing = fs.readFileSync(txtPath, 'utf-8');
      if (hasNotes(existing)) {
        job.log.push('📄 Using existing local .txt file with lyrics...');
        txtContent = existing;
      } else {
        job.log.push('⚠️ Existing local .txt has no lyrics notes. Fetching from USDB...');
      }
    } catch (err: unknown) {
      job.log.push(`⚠️ Failed to read existing .txt: ${errorMessage(err)}`);
    }
  }

  if (
    (!txtContent || !hasNotes(txtContent)) &&
    job.usdbId &&
    serverConfig.usdbUsername &&
    serverConfig.usdbPassword
  ) {
    job.log.push('🔐 Logging in to USDB...');
    try {
      const cookie = await getUsdbCookie();
      job.log.push('📄 Downloading lyrics (.txt)...');
      const fetched = await fetchUsdbTxt(job.usdbId, cookie);
      if (fetched && hasNotes(fetched)) {
        txtContent = fetched;
        job.log.push('✅ Lyrics successfully downloaded from USDB.');
      } else if (fetched) {
        txtContent = fetched;
      }
    } catch {
      job.log.push('Session expired or error – re-logging in...');
      try {
        const cookie = await getUsdbCookie(true);
        const fetched = await fetchUsdbTxt(job.usdbId, cookie);
        if (fetched) {
          txtContent = fetched;
          job.log.push('✅ Lyrics successfully downloaded from USDB.');
        }
      } catch (err: unknown) {
        job.log.push(`⚠️ Failed to fetch lyrics from USDB: ${errorMessage(err)}`);
      }
    }
  } else if (!txtContent) {
    job.log.push('⚠️ No USDB credentials / USDB ID – generating minimal .txt.');
  }
  return txtContent;
}

/**
 * Writes the downloaded media into the song's `.txt`. A separation, an AI sync or an edit may have
 * changed it during the download (#1299): the text on disk wins over `fetched`, the one loaded at
 * the start, and only the headers of the new media change in it. With a new recording the stems of
 * the old one go (#1322).
 */
export function writeDownloadTxt(
  job: DownloadJob,
  { songDir, safeName }: { songDir: string; safeName: string },
  fetched: string | null,
  { audio: newAudio, video: newVideo, cover: newCover }: NewMedia,
): Promise<void> {
  return updateSongTxt(path.join(songDir, `${safeName}.txt`), async (current) => {
    const stems =
      newAudio === null || current === null
        ? {}
        : await dropReplacedStems(songDir, safeName, current, newAudio);
    const audio = newAudio ?? keptAudioFile(songDir, safeName, current, job.audioFile);
    if (!audio) job.log.push('⚠️ No audio file found in the song folder.');
    // without a new cover the song keeps the one it names, else it takes the one of its name
    const oldCovers = [headerValue(current, 'COVER'), `${safeName}-cover.jpg`].filter(Boolean);
    const cover = newCover ?? oldCovers.find((file) => fs.existsSync(path.resolve(songDir, file)));
    // an existing song folder keeps its video when only the audio is downloaded
    const keptVideo = job.songId ? videoHeader(current) : '';
    const keepsText = hasNotes(current) || !hasNotes(fetched);
    if (keepsText && hasSongHeaders(current)) {
      return setHeaders(current, {
        // kept audio that is not found leaves the header alone: the file may only be missing now
        ...(audio ? { MP3: audio } : {}),
        VIDEO: newVideo || keptVideo || null,
        ...(cover ? { COVER: cover } : {}),
        // the offset was that of the replaced recording or video
        ...(newAudio || newVideo ? { VIDEOGAP: null } : {}),
        ...stems,
      });
    }
    const media = {
      mp3: audio ?? `${safeName}.m4a`,
      video: newVideo || keptVideo || (job.songId ? videoHeader(fetched) : ''),
      cover,
    };
    // a song without `.txt` keeps its title and artist, also with lyrics of another name (#2227)
    const ownName: Record<string, string> =
      job.songId && current === null ? { TITLE: job.title, ARTIST: job.artist } : {};
    const text = hasSongHeaders(fetched)
      ? setHeaders(rewriteMediaHeaders(fetched, media), ownName)
      : buildMinimalTxt({ title: job.title, artist: job.artist, ...media });
    return setHeaders(text, stems);
  });
}
