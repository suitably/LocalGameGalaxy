import crypto from 'node:crypto';
import path from 'node:path';
import { AI_JOB_DENIED, needsEditRight } from './aiJobRights';
import { cancelDownloadJob, enqueueDownloadJobs } from './download';
import { removePartialDownloads } from './downloadTarget';
import { OUTSIDE_LIBRARY, allowedDownloadJob, allowedSeparatorJob } from './jobFolders';
import {
  cancelSeparatorJob,
  checkIsInstalled,
  enqueueSeparatorJobs,
  recordSeparationFailure,
} from './separator';
import {
  DOWNLOAD_JOBS,
  SEPARATOR_JOBS,
  endedJob,
  isFinished,
  loadPersistedJobs,
  persistJobs,
  resumeJob,
  shownLog,
} from './jobStore';
import { getSongCache } from './scanner';
import { separationFiles, type SeparatorJobRequest } from './separatorRequest';
import { findSongById } from './songIds';
import { NO_VIDEO_URL, hasRefusedVideoUrl, youTubeVideoUrl } from './videoUrl';
import { resolveSecurePath } from '../../../utils/helpers';
import type { DownloadJob, SeparatorJob, Song } from '../../../core/types';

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
  /** Download into this indexed song's folder (wins over targetDir/safeName; artist/title default to the song's). */
  songId?: string | null;
  /** `false` skips auto vocal separation even when it is on (Melodiq Notes downloads, #941). */
  autoSeparate?: boolean;
}

/**
 * Folder and file base name of an indexed song, or null when its folder is not in a library
 * directory. A song without `.txt` (#568) uses its folder name; the download then writes the `.txt`.
 */
export function songFolderTarget(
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
    artist: req.artist || song.artist,
    title: req.title || song.title,
  };
}

/** `mayInstallTools`: the caller may install programs on the host, here a missing yt-dlp. */
export function addDownloadJobs(
  requests: DownloadJobRequest[] | DownloadJobRequest,
  mayInstallTools = false,
): string[] {
  const list = Array.isArray(requests) ? requests : [requests];
  const jobs: DownloadJob[] = [];

  for (const rawItem of list) {
    const reqItem = resolveDownloadRequest(rawItem, getSongCache());
    if (!reqItem) continue;
    const {
      usdbId,
      artist,
      title,
      videoMode,
      youtubeUrl,
      targetDir,
      safeName,
      skipAudio,
      audioFile,
      songId,
      autoSeparate,
    } = reqItem;
    if (!artist || !title) continue;
    if (hasRefusedVideoUrl(reqItem)) continue;
    const mode = videoMode && ['mp4', 'stream', 'none'].includes(videoMode) ? videoMode : 'none';
    const jobId = crypto.randomBytes(8).toString('hex');
    const job = allowedDownloadJob({
      jobId,
      usdbId: usdbId || null,
      artist,
      title,
      videoMode: mode,
      youtubeUrl: youTubeVideoUrl(youtubeUrl),
      targetDir: targetDir || null,
      safeName: safeName || null,
      skipAudio: !!skipAudio,
      audioFile: audioFile || null,
      songId: songId || null,
      autoSeparate: autoSeparate !== false,
      mayInstallTools,
      status: 'pending',
      progress: 0,
      log: [],
      error: null,
    });
    if (job) jobs.push(job);
  }
  enqueueDownloadJobs(jobs);
  return jobs.map((j) => j.jobId);
}

export function getDownloadJobsList() {
  return Array.from(DOWNLOAD_JOBS.values()).map((j) => ({
    jobId: j.jobId,
    usdbId: j.usdbId,
    artist: j.artist,
    title: j.title,
    videoMode: j.videoMode,
    songId: j.songId,
    status: j.status,
    progress: j.progress,
    error: j.error,
    log: shownLog(j),
  }));
}

export function getDownloadJob(jobId: string): DownloadJob | null {
  return DOWNLOAD_JOBS.get(jobId) || null;
}

export async function checkSeparatorInstalled(): Promise<boolean> {
  return await checkIsInstalled();
}

export function addSeparatorInstallJob(): string {
  const jobId = crypto.randomBytes(8).toString('hex');
  const job: SeparatorJob = {
    jobId,
    type: 'install',
    status: 'pending',
    progress: 0,
    log: [],
    error: null,
  };
  enqueueSeparatorJobs([job]);
  return jobId;
}

export function getSeparatorJobsList() {
  const songCache = getSongCache();
  return Array.from(SEPARATOR_JOBS.values()).map((j) => {
    const song = j.songId ? findSongById(songCache, j.songId) : undefined;
    return {
      jobId: j.jobId,
      songId: song?.id ?? j.songId,
      artist: song?.artist,
      title: song?.title || j.safeName,
      type: j.type,
      status: j.status,
      progress: j.progress,
      error: j.error,
      failure: j.failure,
      log: shownLog(j),
      safeName: j.safeName,
    };
  });
}

export function getSeparatorJob(jobId: string): SeparatorJob | null {
  return SEPARATOR_JOBS.get(jobId) || null;
}

export interface QueuedSeparatorJobs {
  jobIds: string[];
  /** Requests the caller has no right to; malformed ones are skipped. */
  refused: { songId?: string; error: string }[];
}

/** Without `mayEditSongs` only first separations are queued (`aiJobRights.ts`, #2232). */
export function addSeparatorJobs(
  requests: SeparatorJobRequest[] | SeparatorJobRequest,
  { mayEditSongs = false }: { mayEditSongs?: boolean } = {},
): QueuedSeparatorJobs {
  const list = Array.isArray(requests) ? requests : [requests];
  const jobs: SeparatorJob[] = [];
  const refused: QueuedSeparatorJobs['refused'] = [];

  for (const rawItem of list) {
    const { songId } = rawItem;
    // the request is not checked: an installation has a route of its own, which needs more rights
    const type = rawItem.type === 'full-sync' ? 'full-sync' : 'separate';
    const song = (songId && getSongCache().find((s) => s.id === songId)) || null;
    if (!mayEditSongs && needsEditRight(type, song)) {
      refused.push({ songId, error: AI_JOB_DENIED });
      continue;
    }
    // without the right the song decides the files: the request could name those of another one
    const { songDir, audioFile, vocalsFile, txtFile, safeName } = separationFiles(
      mayEditSongs ? rawItem : {},
      song,
    );
    if (!songId || !songDir || !audioFile) continue;

    const jobId = crypto.randomBytes(8).toString('hex');
    const job = allowedSeparatorJob({
      jobId,
      type,
      songId,
      songDir,
      audioFile,
      vocalsFile: vocalsFile || null,
      txtFile,
      safeName,
      ...(mayEditSongs ? {} : { onlyFirstSeparation: true }),
      status: 'pending',
      progress: 0,
      log: [],
      error: null,
    });
    if (job) jobs.push(job);
  }
  enqueueSeparatorJobs(jobs);
  return { jobIds: jobs.map((j) => j.jobId), refused };
}

/** Removes one job from the list and cancels it (#1527), or removes all finished ones. */
export function clearDownloadJobs(jobId?: string): void {
  if (jobId) {
    cancelDownloadJob(jobId);
    DOWNLOAD_JOBS.delete(jobId);
  } else {
    for (const [id, j] of DOWNLOAD_JOBS.entries()) {
      if (j.status === 'done' || j.status === 'error') {
        DOWNLOAD_JOBS.delete(id);
      }
    }
  }
  persistJobs();
}

/** Like `clearDownloadJobs`, for separations, AI syncs and the installation. */
export function clearSeparatorJobs(jobId?: string): void {
  if (jobId) {
    cancelSeparatorJob(jobId);
    SEPARATOR_JOBS.delete(jobId);
  } else {
    for (const [id, j] of SEPARATOR_JOBS.entries()) {
      if (j.status === 'done' || j.status === 'error') {
        SEPARATOR_JOBS.delete(id);
      }
    }
  }
  persistJobs();
}

/**
 * Lists and queues the jobs saved before the server stopped (#943): pending jobs run again,
 * interrupted ones start over or give up (see `resumeJob`; their partial downloads deleted), finished
 * ones stay listed for a day. A job outside the library folders (#1281) ends with an error, and
 * nothing in its folder is touched. Jobs already in memory are skipped, so a second call adds nothing.
 */
export function restoreJobQueues(): { download: number; separator: number } {
  const saved = loadPersistedJobs();
  const download = saved.download
    .filter((j) => !DOWNLOAD_JOBS.has(j.jobId))
    .map((j) => {
      if (isFinished(j)) return j;
      if (hasRefusedVideoUrl(j)) return endedJob(j, NO_VIDEO_URL);
      const allowed = allowedDownloadJob({ ...j, youtubeUrl: youTubeVideoUrl(j.youtubeUrl) });
      if (!allowed) return endedJob(j, OUTSIDE_LIBRARY);
      const job = resumeJob(allowed);
      // also when it is not started again: a song folder keeps no `.part` leftovers
      if (j.status === 'running') removePartialDownloads(job);
      return job;
    });
  const separator = saved.separator
    .filter((j) => !SEPARATOR_JOBS.has(j.jobId))
    .map((j) => {
      if (isFinished(j)) return j;
      const allowed = allowedSeparatorJob(j);
      if (!allowed) return endedJob(j, OUTSIDE_LIBRARY);
      const job = resumeJob(allowed);
      // a separation that restarts interrupted too often marks its song for a retry (#944)
      if (j.status === 'running' && job.status === 'error')
        void recordSeparationFailure(job, new Error(job.error ?? ''), null);
      return job;
    });
  const pending = (j: { status: string }) => j.status === 'pending';
  for (const job of download) if (!pending(job)) DOWNLOAD_JOBS.set(job.jobId, job);
  for (const job of separator) if (!pending(job)) SEPARATOR_JOBS.set(job.jobId, job);
  enqueueDownloadJobs(download.filter(pending));
  enqueueSeparatorJobs(separator.filter(pending));
  if (download.length + separator.length > 0) {
    persistJobs();
    console.log(
      `[Jobs] Restored ${download.length} download and ${separator.length} separator jobs`,
    );
  }
  return { download: download.length, separator: separator.length };
}
