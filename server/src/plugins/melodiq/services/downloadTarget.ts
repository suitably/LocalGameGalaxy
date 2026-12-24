import fs from 'node:fs';
import path from 'node:path';
import { serverConfig } from '../../../config';
import { sanitizeFilename } from '../../../utils/helpers';
import type { DownloadJob } from '../../../core/types';

/** Where a download without a folder of its own creates one. */
export const downloadBaseDir = (): string =>
  serverConfig.downloadDir || serverConfig.directories[0] || process.cwd();

/** The job's song folder and file base name. */
export function downloadTarget(job: DownloadJob): { songDir: string; safeName: string } {
  const safeName =
    job.safeName || `${sanitizeFilename(job.artist)} - ${sanitizeFilename(job.title)}`;
  return { songDir: job.targetDir || path.join(downloadBaseDir(), safeName), safeName };
}

/** Where yt-dlp writes until a job's media are complete; hidden, so scan and song ZIP skip it. */
export const partialDownloadDir = (songDir: string): string => path.join(songDir, '.download');

/** yt-dlp leftovers of an interrupted run: `.part`/`.ytdl` files, fragments, `.temp.` and `.f<id>.` files. */
const PARTIAL_DOWNLOAD = /(\.part|\.ytdl|\.part-Frag\d+|\.temp\.\w+|\.f\d+\.\w+(\.part)?)$/;

/**
 * Deletes the half-written files a download left in its song folder when the server stopped
 * during it (#943), so the restarted job writes each file once. Only names of this song.
 */
export function removePartialDownloads(job: DownloadJob): void {
  const { songDir, safeName } = downloadTarget(job);
  let files: string[];
  try {
    files = fs.readdirSync(songDir);
  } catch {
    return;
  }
  const removed = files.filter(
    (f) =>
      path.join(songDir, f) === partialDownloadDir(songDir) ||
      (f.startsWith(`${safeName}.`) && PARTIAL_DOWNLOAD.test(f.slice(safeName.length))),
  );
  for (const f of removed) fs.rmSync(path.join(songDir, f), { recursive: true, force: true });
  if (removed.length > 0) job.log.push(`🧹 Removed partial files: ${removed.join(', ')}`);
}
