import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { serverConfig } from '../../../config';
import { scanSongs, addOrUpdateSongInCache } from './scanner';
import { enqueueSeparatorJobs } from './separator';
import { cancelJob, runCancellable, untilCancelled } from './jobCancellation';
import { DOWNLOAD_JOBS, persistJobs } from './jobStore';
import { announceDownloadedSong } from './downloadEvents';
import { downloadMedia } from './downloadMedia';
import { downloadTarget } from './downloadTarget';
import { assertMayChangeSong } from './existingSong';
import { rememberSource } from './downloadSource';
import { resolveLyricsTxt, writeDownloadTxt } from './downloadTxt';
import { youTubeVideoUrl } from './videoUrl';
import { ensureYtDlp, spawnYtDlp } from './ytdlp';
import { cleanSearchTerm } from './ultrastarTxt';
import type { DownloadJob, SeparatorJob, Song } from '../../../core/types';

const jobQueue: DownloadJob[] = [];
let isQueueRunning = false;

const errorMessage = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/** The job's YouTube URL, or the first search hit for "artist title" without bracketed suffixes. */
async function resolveYoutubeUrl(
  ytBin: string,
  job: DownloadJob,
  signal: AbortSignal,
): Promise<string> {
  if (job.youtubeUrl) return job.youtubeUrl;
  job.log.push('📡 Resolving YouTube URL...');
  const searchQuery = `ytsearch1:${cleanSearchTerm(job.artist)} ${cleanSearchTerm(job.title)}`;
  const args = ['--print', 'webpage_url', '--no-playlist', '--', searchQuery];
  const ytOut = await spawnYtDlp(ytBin, args, undefined, signal);
  const resolvedUrl = youTubeVideoUrl(ytOut.trim().split('\n')[0]);
  if (!resolvedUrl) {
    throw new Error(`Failed to resolve YouTube URL for: ${job.artist} - ${job.title}`);
  }
  job.log.push(`📡 Resolved URL: ${resolvedUrl}`);
  return resolvedUrl;
}

/**
 * Queues vocal separation for the downloaded song when auto separation is enabled and the
 * download did not opt out (Melodiq Notes downloads need no karaoke stems, #941).
 */
function enqueueAutoSeparation(
  job: DownloadJob,
  songDir: string,
  safeName: string,
  newAudio: string | null,
  indexedSong: Song | null,
) {
  if (!serverConfig.autoVocalSeparation) return;
  if (!job.autoSeparate) {
    job.log.push('⏩ Auto Vocal Separation skipped for this download.');
    return;
  }
  // the audio the song kept may be the instrumental of an earlier separation: never split that one
  const keptAudio = indexedSong?.originalAudio ?? indexedSong?.audio;
  const keptFile = keptAudio && path.isAbsolute(keptAudio) ? path.basename(keptAudio) : null;
  const audioFile = newAudio ?? keptFile;
  if (!audioFile || (!newAudio && indexedSong?.hasSeparation)) {
    job.log.push('⏩ Auto Vocal Separation skipped: no new audio to separate.');
    return;
  }
  job.log.push(`🎤 Auto Vocal Separation is enabled. Queuing separator job...`);
  const sepJob: SeparatorJob = {
    jobId: crypto.randomBytes(8).toString('hex'),
    type: 'separate',
    songId: indexedSong ? indexedSong.id : safeName,
    songDir,
    audioFile,
    txtFile: `${safeName}.txt`,
    safeName,
    requestedBy: job.requestedBy,
    status: 'pending',
    progress: 0,
    log: [],
    error: null,
  };
  enqueueSeparatorJobs([sepJob]);
}

async function runDownloadJob(job: DownloadJob, signal: AbortSignal): Promise<void> {
  try {
    job.status = 'running';
    assertMayChangeSong(job);
    const ytBin = await untilCancelled(ensureYtDlp(job), signal);

    const { songDir, safeName } = downloadTarget(job);
    const txtPath = path.join(songDir, `${safeName}.txt`);
    const isNewSong = !fs.existsSync(txtPath);
    const txtContent = await untilCancelled(resolveLyricsTxt(job, txtPath), signal);
    job.progress = 15;
    // only now: a job that gets no lyrics leaves no folder behind (#2261)
    fs.mkdirSync(songDir, { recursive: true });
    job.log.push(`📁 Folder: ${songDir}`);

    const url = await resolveYoutubeUrl(ytBin, job, signal);
    const newMedia = await downloadMedia(ytBin, job, url, { songDir, safeName }, signal);

    await writeDownloadTxt(job, { songDir, safeName }, txtContent, newMedia);
    job.log.push('✅ .txt written.');

    // Index right away so the UI has the song (and its id) before the rescan
    let indexedSong: Song | null = null;
    try {
      indexedSong = await addOrUpdateSongInCache(txtPath);
      if (indexedSong) job.log.push('⚡ Immediately added to song cache.');
    } catch (e) {
      console.warn('[Download] Failed to instantly index song:', e);
    }
    // at once, before the song can be queued. Opting out counts for a new song only: one that was
    // there keeps its place, e.g. when its stems were deleted with the replaced recording
    if (indexedSong && !signal.aborted && (job.autoSeparate || isNewSong)) {
      announceDownloadedSong(indexedSong.id, job.autoSeparate);
    }
    if (indexedSong) {
      job.songId = indexedSong.id;
      await rememberSource(job, indexedSong, url);
    }
    // done only now, so a client polling the status gets the song id with it
    job.progress = 100;
    job.status = 'done';
    job.log.push(`🎉 Saved to: ${songDir}`);

    if (!signal.aborted) enqueueAutoSeparation(job, songDir, safeName, newMedia.audio, indexedSong);
    setTimeout(scanSongs, 1000);
  } catch (err: unknown) {
    job.status = 'error';
    job.error = errorMessage(err);
    job.log.push(`❌ ${job.error}`);
  }
}

async function processJobQueue(): Promise<void> {
  if (isQueueRunning || jobQueue.length === 0) return;
  isQueueRunning = true;
  while (jobQueue.length > 0) {
    const job = jobQueue.shift();
    if (job) {
      // sets `running` before its first await
      const run = runCancellable(job.jobId, (signal) => runDownloadJob(job, signal));
      persistJobs();
      try {
        await run;
      } catch (e) {
        console.error('Job failed:', e);
      }
      persistJobs();
    }
  }
  isQueueRunning = false;
}

/** A waiting job does not run any more, a running one stops. */
export const cancelDownloadJob = (jobId: string): void => cancelJob(jobQueue, jobId);

/** Lists and queues the jobs, saves the queue once and starts it if it is idle. */
export function enqueueDownloadJobs(jobs: DownloadJob[]): void {
  if (jobs.length === 0) return;
  for (const job of jobs) {
    DOWNLOAD_JOBS.set(job.jobId, job);
    jobQueue.push(job);
  }
  persistJobs();
  processJobQueue().catch((e: unknown) => console.error('[Download] Queue processing failed:', e));
}
