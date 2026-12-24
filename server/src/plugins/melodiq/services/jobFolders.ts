import path from 'node:path';
import { serverConfig } from '../../../config';
import { resolveSecureTarget } from '../../../utils/helpers';
import { downloadBaseDir, downloadTarget } from './downloadTarget';
import type { DownloadJob, SeparatorJob } from '../../../core/types';

/**
 * Which folders and files a job may touch (#1281): requests and `melodiq-jobs.json` name them, so
 * they are checked before a job is queued [ID: SERVER-MELODIQ-JOB-FOLDERS]
 */

export const OUTSIDE_LIBRARY =
  'The song folder is not in a library folder of the server; the job was not started.';

/**
 * The library directories and the download folder. The latter need not be in the library, and its
 * songs are separated too (automatic separation after a download).
 */
const jobDirs = (): string[] =>
  [...serverConfig.directories, serverConfig.downloadDir].filter((dir) => dir !== null);

const isText = (value: unknown): value is string => typeof value === 'string' && value !== '';

const isPlainName = (name: unknown): boolean =>
  isText(name) && path.basename(name) === name && name !== '.' && name !== '..';

/** The job with its folder resolved; null when it would write outside the allowed folders. */
export function allowedDownloadJob(job: DownloadJob): DownloadJob | null {
  const { artist, title, targetDir } = job;
  if (!isText(artist) || !isText(title)) return null;
  if (job.safeName && !isPlainName(job.safeName)) return null;
  if (targetDir && !isText(targetDir)) return null;
  const { songDir, safeName } = downloadTarget(job);
  const dirs = targetDir ? jobDirs() : [downloadBaseDir()];
  const folder = resolveSecureTarget(songDir, dirs);
  if (!folder || !resolveSecureTarget(path.join(folder, `${safeName}.txt`), dirs)) return null;
  return targetDir ? { ...job, targetDir: folder } : job;
}

/** The job with its folder resolved; null when its folder or a file is outside the allowed ones. */
export function allowedSeparatorJob(job: SeparatorJob): SeparatorJob | null {
  if (job.type === 'install') return job;
  const dirs = jobDirs();
  const songDir = isText(job.songDir) ? resolveSecureTarget(job.songDir, dirs) : null;
  if (!songDir) return null;
  const files: unknown[] = [job.audioFile, job.txtFile, job.vocalsFile].filter(Boolean);
  const allowed = files.every(
    (file) => isText(file) && resolveSecureTarget(path.join(songDir, file), dirs) !== null,
  );
  return allowed ? { ...job, songDir } : null;
}
