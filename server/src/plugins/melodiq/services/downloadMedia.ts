import fs from 'node:fs';
import path from 'node:path';
import type { DownloadJob } from '../../../core/types';
import { storeNewAudio } from './downloadAudio';
import { partialDownloadDir } from './downloadTarget';
import { isAudioInFolder } from './folderAudio';
import { inSongFolder } from './songFolder';
import { spawnYtDlp } from './ytdlp';

/**
 * Audio and video of a download job. yt-dlp keeps a file that already exists and reports success
 * (#1321), so it writes into a sub-folder of its own; the song's files are replaced only when
 * everything is complete, and a failed job leaves them alone [ID: SERVER-MELODIQ-DOWNLOAD-MEDIA]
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
): Promise<string> {
  // `-o` is a template: a `%` in the folder name has to be doubled
  const output = file.replaceAll('%', '%%');
  await spawnYtDlp(ytBin, [...args, '-o', output, '--no-playlist', url], (l) => job.log.push(l));
  if (!fs.existsSync(file)) throw new Error(`yt-dlp wrote no ${path.basename(file)}`);
  return file;
}

/** What a download put into the song folder. */
export interface NewMedia {
  /** File name of the new recording; null when the song keeps its audio. */
  audio: string | null;
  /** Value for `#VIDEO`: the MP4's name, the stream URL or '' for no new video. */
  video: string;
}

/** The song's MP4 name; another one while a song of the folder has a file of that name as audio. */
async function videoFileName({ songDir, safeName }: MediaTarget): Promise<string> {
  const usual = `${safeName}.mp4`;
  return (await isAudioInFolder(songDir, usual)) ? `${safeName}-video.mp4` : usual;
}

/** Downloads the media the job asks for and then puts them in the place of the old ones. */
export async function downloadMedia(
  ytBin: string,
  job: DownloadJob,
  url: string,
  target: MediaTarget,
): Promise<NewMedia> {
  const { songDir } = target;
  const partDir = partialDownloadDir(songDir);
  await fs.promises.rm(partDir, { recursive: true, force: true });
  await fs.promises.mkdir(partDir);
  try {
    let audio: string | null = null;
    if (job.skipAudio) {
      job.log.push('⏩ Skipping audio download as requested.');
    } else {
      job.log.push('🎵 Downloading audio...');
      audio = await download(ytBin, job, url, AUDIO_ARGS, path.join(partDir, 'audio.m4a'));
    }
    job.progress = 55;
    job.log.push('✅ Audio and cover done.');

    let video: string | null = null;
    if (job.videoMode === 'mp4') {
      job.log.push('🎬 Downloading video (MP4)...');
      video = await download(ytBin, job, url, VIDEO_ARGS, path.join(partDir, 'video.mp4'));
      job.log.push('✅ Video done.');
    } else if (job.videoMode === 'stream') {
      job.log.push(`📡 Stream URL: ${url}`);
    }
    job.progress = 85;

    return await inSongFolder(songDir, async () => {
      const videoFile = video && (await videoFileName(target));
      const newAudio = audio && (await storeNewAudio(target, audio));
      if (video && videoFile) {
        await fs.promises.rename(video, path.join(songDir, videoFile));
        return { audio: newAudio, video: videoFile };
      }
      return { audio: newAudio, video: job.videoMode === 'stream' ? url : '' };
    });
  } finally {
    await fs.promises.rm(partDir, { recursive: true, force: true });
  }
}
