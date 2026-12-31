import crypto from 'node:crypto';
import path from 'node:path';
import { AI_JOB_DENIED, needsEditRight } from './aiJobRights';
import { cancelDownloadJob, enqueueDownloadJobs } from './download';
import { resolveDownloadRequest, type DownloadJobRequest } from './downloadRequest';
import { downloadTarget, removePartialDownloads } from './downloadTarget';
import { SONG_EXISTS, changesSongWithoutRight, forSongOfFolder } from './existingSong';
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
import type { DownloadJob, SeparatorJob, Song } from '../../../core/types';

/** What the caller of `addDownloadJobs` may do, nothing without it, and which key it has. */
export type DownloadRights = Pick<DownloadJob, 'mayInstallTools' | 'mayEditSongs' | 'requestedBy'>;

export interface QueuedDownloads {
  jobIds: string[];
  /** Requests that were understood but not allowed, with the reason; malformed ones are skipped. */
  refused: { artist: string; title: string; error: string }[];
}

/** The job among `jobs` that is still to end and downloads into the same song folder. */
const openJobForFolder = (job: DownloadJob, jobs: Iterable<DownloadJob>): DownloadJob | undefined =>
  [...jobs].find(
    (other) => !isFinished(other) && downloadTarget(other).songDir === downloadTarget(job).songDir,
  );

export function addDownloadJobs(
  requests: DownloadJobRequest[] | DownloadJobRequest,
  { mayInstallTools = false, mayEditSongs = false, requestedBy }: DownloadRights = {},
): QueuedDownloads {
  const list = Array.isArray(requests) ? requests : [requests];
  const jobs: DownloadJob[] = [];
  const jobIds: string[] = [];
  const refused: QueuedDownloads['refused'] = [];
  const refuse = ({ artist, title }: DownloadJobRequest, error: string) =>
    refused.push({ artist, title, error });

  for (const rawItem of list) {
    if (hasRefusedVideoUrl(rawItem)) {
      refuse(rawItem, NO_VIDEO_URL);
      continue;
    }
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
      newSongsOnly,
    } = reqItem;
    if (!artist || !title) continue;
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
      lyricsOptional: !!songId,
      autoSeparate: autoSeparate !== false,
      mayInstallTools,
      mayEditSongs: mayEditSongs && !newSongsOnly,
      requestedBy,
      status: 'pending',
      progress: 0,
      log: [],
      error: null,
    });
    if (!job) continue;
    // Two phones want the same new song: both wait for one job, a second one would fail (#2233)
    const open = newSongsOnly && openJobForFolder(job, [...DOWNLOAD_JOBS.values(), ...jobs]);
    if (open) {
      jobIds.push(open.jobId);
    } else if (changesSongWithoutRight(job)) {
      refuse(rawItem, SONG_EXISTS);
    } else {
      jobs.push(forSongOfFolder(job, getSongCache()));
      jobIds.push(jobId);
    }
  }
  enqueueDownloadJobs(jobs);
  return { jobIds, refused };
}

/**
 * The song a finished download is in the library now, and whether it still lacks stems: what the
 * Linux host app needs to ask another device for them. `songs` are the library's by `.txt` path.
 */
function downloadedSong(
  job: DownloadJob,
  songs: ReadonlyMap<string, Song>,
): { librarySongId?: string; separable?: boolean } {
  if (job.status !== 'done') return {};
  const { songDir, safeName } = downloadTarget(job);
  const song = songs.get(path.resolve(songDir, `${safeName}.txt`));
  return song ? { librarySongId: song.id, separable: !song.hasSeparation } : {};
}

export function getDownloadJobsList() {
  const jobs = Array.from(DOWNLOAD_JOBS.values());
  // clients ask every few seconds: the library is gone through once, not once per job
  const library = jobs.some((j) => j.status === 'done') ? getSongCache() : [];
  const songs = new Map(
    library.filter((s) => s.txtPath).map((s) => [path.resolve(s.txtPath), s] as const),
  );
  return jobs.map((j) => ({
    ...downloadedSong(j, songs),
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
  { mayEditSongs = false, requestedBy }: Pick<DownloadRights, 'mayEditSongs' | 'requestedBy'> = {},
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
      requestedBy,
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
