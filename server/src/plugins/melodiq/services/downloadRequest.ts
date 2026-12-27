import path from 'node:path';
import { resolveSecurePath } from '../../../utils/helpers';
import type { Song } from '../../../core/types';

/** What `POST /api/usdb/download` takes, and the song it is for [ID: SERVER-MELODIQ-DOWNLOAD-REQUEST] */

export interface DownloadJobRequest {
  usdbId?: string | null;
  artist: string;
  title: string;
  videoMode?: 'mp4' | 'stream' | 'none';
  youtubeUrl?: string | null;
  targetDir?: string | null;
  safeName?: string | null;
  skipAudio?: boolean;
  audioFile?: string | null;
  /** Download into this indexed song's folder (wins over targetDir/safeName, and its artist/title over those here). */
  songId?: string | null;
  /** `false` skips auto vocal separation even when it is on (Melodiq Notes downloads, #941). */
  autoSeparate?: boolean;
  /** Queue it without the caller's right to edit songs: a Melodiq host asks for a phone (#2233). */
  newSongsOnly?: boolean;
}

/**
 * Folder and file base name of an indexed song, or null when its folder is not in a library
 * directory. A song without `.txt` (#568) uses its folder name; the download then writes the `.txt`.
 */
function songFolderTarget(
  song: Pick<Song, 'txtPath'> & Partial<Pick<Song, 'folder'>>,
  allowedDirs?: string[],
): { targetDir: string; safeName: string } | null {
  const folder = song.txtPath ? path.dirname(song.txtPath) : song.folder;
  if (!folder) return null;
  const targetDir = resolveSecurePath(folder, allowedDirs);
  if (!targetDir) return null;
  const safeName = song.txtPath
    ? path.basename(song.txtPath).replace(/\.txt$/i, '')
    : path.basename(targetDir);
  return { targetDir, safeName };
}

/** The request with an existing song's folder filled in; null for an unknown or inaccessible song. */
export function resolveDownloadRequest(
  req: DownloadJobRequest,
  songs: (Pick<Song, 'id' | 'txtPath' | 'artist' | 'title'> & Partial<Pick<Song, 'folder'>>)[],
  allowedDirs?: string[],
): DownloadJobRequest | null {
  if (!req.songId) return req;
  const song = songs.find((s) => s.id === req.songId);
  const target = song ? songFolderTarget(song, allowedDirs) : null;
  if (!song || !target) return null;
  return {
    ...req,
    ...target,
    artist: song.artist || req.artist,
    title: song.title || req.title,
  };
}
