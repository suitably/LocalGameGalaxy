import fs from 'node:fs';
import path from 'node:path';
import type { DownloadJob } from '../../../core/types';
import { storeNewAudio } from './downloadAudio';
import { partialDownloadDir } from './downloadTarget';
import { assertMayChangeSong } from './existingSong';
import { isAudioInFolder } from './folderAudio';
import { newMediaFileName } from './mediaFileName';
import { inSongFolder } from './songFolder';
import { spawnYtDlp } from './ytdlp';

/**
 * Cover, audio and video of a download job. yt-dlp keeps a file that already exists and reports
 * success (#1321), so it writes into a sub-folder of its own; the song's files are replaced only
 * when everything is complete, and a failed job leaves them alone [ID: SERVER-MELODIQ-DOWNLOAD-MEDIA]
 */

interface MediaTarget {
  songDir: string;
  safeName: string;
}

const AUDIO_ARGS = [
  // YouTube's AAC as it is: no second lossy encode, and M4A's frame index seeks exactly
  // (browsers land up to a second off in VBR MP3s, which breaks note alignment)
  '-f',
  'bestaudio[ext=m4a]/bestaudio',
  '--extract-audio',
  '--audio-format',
  'm4a',
  '--audio-quality',
  '0',
];

const VIDEO_ARGS = [
  '-f',
  'bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best',
  '--merge-output-format',
  'mp4',
];

async function download(
  ytBin: string,
  job: DownloadJob,
  url: string,
  args: string[],
  file: string,
  signal: AbortSignal,
): Promise<string> {
  // `-o` is a template: a `%` in the folder name has to be doubled
  const output = file.replaceAll('%', '%%');
  const onLine = (line: string) => job.log.push(line);
  await spawnYtDlp(ytBin, [...args, '-o', output, '--no-playlist', '--', url], onLine, signal);
  if (!fs.existsSync(file)) throw new Error(`yt-dlp wrote no ${path.basename(file)}`);
  return file;
}

/** Downloads the thumbnail to `<file>.jpg` or so; failures are logged, not thrown. */
async function downloadCover(
  ytBin: string,
  job: DownloadJob,
  url: string,
  file: string,
  signal: AbortSignal,
): Promise<string | null> {
  job.log.push('🖼️ Downloading cover...');
  const args = ['--write-thumbnail', '--convert-thumbnails', 'jpg', '--skip-download'];
  const output = file.replaceAll('%', '%%');
  const onLine = (line: string) => job.log.push(line);
  try {
    await spawnYtDlp(ytBin, [...args, '-o', output, '--no-playlist', '--', url], onLine, signal);
    job.progress = 25;
  } catch (err: unknown) {
    signal.throwIfAborted();
    const reason = err instanceof Error ? err.message : String(err);
    job.log.push(`⚠️ Failed to download cover: ${reason}`);
    return null; // what a failed run left may be incomplete: the song keeps its cover
  }
  const thumbs = ['.jpg', '.png', '.jpeg', '.webp'].map((ext) => `${file}${ext}`);
  return thumbs.find((thumb) => fs.existsSync(thumb)) ?? null;
}

/** What a download put into the song folder. */
export interface NewMedia {
  /** File name of the new recording; null when the song keeps its audio. */
  audio: string | null;
  /** Value for `#VIDEO`: the MP4's name, the stream URL or '' for no new video. */
  video: string;
  /** File name of the new cover; null when there is no new one. */
  cover: string | null;
}

/** The song's MP4 name; another one while a song of the folder has a file of that name as audio. */
async function videoFileName(target: MediaTarget): Promise<string> {
  const { songDir, safeName } = target;
  const isAudio = await isAudioInFolder(songDir, `${safeName}.mp4`);
  const base = isAudio ? `${safeName}-video` : safeName;
  return newMediaFileName(target, { base, ext: '.mp4', header: 'VIDEO' });
}

/** Moves a downloaded cover into the song folder; its file name, or null when that fails. */
async function storeCover(target: MediaTarget, downloaded: string): Promise<string | null> {
  const base = `${target.safeName}-cover`;
  const file = await newMediaFileName(target, { base, ext: '.jpg', header: 'COVER' });
  try {
    await fs.promises.rename(downloaded, path.join(target.songDir, file));
    return file;
  } catch {
    return null; // the new audio and video count, also without a new cover
  }
}

/** Downloads the media the job asks for and then puts them in the place of the old ones. */
export async function downloadMedia(
  ytBin: string,
  job: DownloadJob,
  url: string,
  target: MediaTarget,
  signal: AbortSignal,
): Promise<NewMedia> {
  const { songDir } = target;
  const partDir = partialDownloadDir(songDir);
  await fs.promises.rm(partDir, { recursive: true, force: true });
  await fs.promises.mkdir(partDir);
  try {
    const thumb = await downloadCover(ytBin, job, url, path.join(partDir, 'cover'), signal);

    let audio: string | null = null;
    if (job.skipAudio) {
      job.log.push('⏩ Skipping audio download as requested.');
    } else {
      job.log.push('🎵 Downloading audio...');
      const file = path.join(partDir, 'audio.m4a');
      audio = await download(ytBin, job, url, AUDIO_ARGS, file, signal);
    }
    job.progress = 55;
    job.log.push('✅ Audio and cover done.');

    let video: string | null = null;
    if (job.videoMode === 'mp4') {
      job.log.push('🎬 Downloading video (MP4)...');
      const file = path.join(partDir, 'video.mp4');
      video = await download(ytBin, job, url, VIDEO_ARGS, file, signal);
      job.log.push('✅ Video done.');
    } else if (job.videoMode === 'stream') {
      job.log.push(`📡 Stream URL: ${url}`);
    }
    job.progress = 85;

    return await inSongFolder(songDir, async () => {
      // from here on the song's files change: a job cancelled later still finishes
      signal.throwIfAborted();
      assertMayChangeSong(job);
      const videoFile = video && (await videoFileName(target));
      const newAudio = audio && (await storeNewAudio(target, audio));
      if (video && videoFile) await fs.promises.rename(video, path.join(songDir, videoFile));
      return {
        audio: newAudio,
        video: videoFile ?? (job.videoMode === 'stream' ? url : ''),
        cover: thumb && (await storeCover(target, thumb)),
      };
    });
  } finally {
    await fs.promises.rm(partDir, { recursive: true, force: true });
  }
}
