/**
 * Song downloads onto this device [ID: LIB-DEVICE-SONGS-DOWNLOADS]
 *
 * One after the other, with the job fields of the companion server's list (`GET /api/usdb/jobs`).
 * The `.txt` is written last, so a song shows up only when it is complete. Jobs live as long as
 * the page: after a restart the app does not know them, which Melodiq reports as lost.
 */
import {
  cleanSearchTerm,
  extractYouTubeId,
  hasNotes,
  hasSongHeaders,
  headerValue,
  rewriteMediaHeaders,
} from '../../../server/src/plugins/melodiq/services/ultrastarTxt';
import { createLogger } from '../logger';
import { randomHex } from '../secureRandom';
import { deviceSongId, songBaseName } from './deviceSongIds';
import { SongStore } from './songStorePlugin';
import { fetchUsdbLyrics } from './usdbClient';

const log = createLogger('DeviceDownloads');

export interface DeviceDownloadRequest {
  usdbId: string;
  artist: string;
  title: string;
  /** Takes the recording from this video; otherwise from the lyrics' own or a search. */
  youtubeUrl?: string;
  /** For a phone that may not change songs: one that is stored stays as it is (#2233). */
  newSongsOnly?: boolean;
}

export const SONG_STORED = 'This song is already there, and this phone may not replace it';

export interface DeviceDownloadJob {
  jobId: string;
  songId?: string;
  safeName: string;
  usdbId: string;
  artist: string;
  title: string;
  videoMode: 'stream';
  status: 'pending' | 'running' | 'done' | 'error';
  progress: number;
  error: string | null;
  log: string[];
}

interface QueuedDownload {
  job: DeviceDownloadJob;
  youtubeUrl?: string;
  newSongsOnly?: boolean;
  cancelled: boolean;
}

/** Progress of the steps around the recording, in percent of the job. */
const LYRICS_DONE = 10;
const AUDIO_DONE = 95;

const downloads = new Map<string, QueuedDownload>();
const listeners = new Set<() => void>();
let running: Promise<void> | null = null;

/** Called when songs on the device changed (downloaded or deleted). */
export function onDeviceSongsChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const songsChanged = () => listeners.forEach((listener) => listener());

/** The video the lyrics were timed to: `a=` (audio) before `v=` in USDB's `#VIDEO`. */
export function videoOfLyrics(txt: string): string | null {
  const video = headerValue(txt, 'VIDEO');
  const [, audioId] = /(?:^|,)\s*a=([\w-]{11})(?:,|$)/.exec(video) ?? [];
  return audioId ?? extractYouTubeId(video);
}

async function findVideo(artist: string, title: string): Promise<string> {
  const query = `${cleanSearchTerm(artist)} ${cleanSearchTerm(title)}`;
  const { videos } = await SongStore.searchVideos({ query, limit: 1 });
  if (!videos[0]) throw new Error(`No video found for: ${artist} - ${title}`);
  return videos[0].id;
}

/** Downloads the wanted recording; one that YouTube no longer has is replaced by a search hit. */
async function downloadRecording(download: QueuedDownload, lyrics: string) {
  const { job, youtubeUrl } = download;
  const fetchAudio = async (videoId: string) => ({
    videoId,
    ...(await SongStore.downloadAudio({
      jobId: job.jobId,
      videoId,
      folder: job.safeName,
      name: job.safeName,
    })),
  });
  const chosen = extractYouTubeId(youtubeUrl);
  if (chosen) return fetchAudio(chosen);
  const timedTo = videoOfLyrics(lyrics);
  if (timedTo) {
    try {
      return await fetchAudio(timedTo);
    } catch (e) {
      if (download.cancelled) throw e;
      log.debug('the lyrics name a video that cannot be downloaded:', e);
    }
  }
  return fetchAudio(await findVideo(job.artist, job.title));
}

async function run(download: QueuedDownload): Promise<void> {
  const { job } = download;
  job.status = 'running';
  try {
    const lyrics = await fetchUsdbLyrics(job.usdbId);
    if (!hasNotes(lyrics) || !hasSongHeaders(lyrics)) throw new Error('USDB has no notes for it');
    // it may have been stored since the job was queued
    if (download.newSongsOnly && (await isStored(job.safeName))) throw new Error(SONG_STORED);
    if (download.cancelled) return;
    job.progress = LYRICS_DONE;
    const { videoId, audio, cover } = await downloadRecording(download, lyrics);
    if (download.cancelled) {
      // cancelled after yt-dlp had ended; a cancelled one leaves nothing behind itself
      await removeUnfinished(job.safeName);
      return;
    }
    const path = `${job.safeName}/${job.safeName}.txt`;
    const text = rewriteMediaHeaders(lyrics, {
      mp3: audio,
      video: `https://www.youtube.com/watch?v=${videoId}`,
      cover: cover ?? undefined,
    });
    await SongStore.writeText({ path, text });
    job.songId = deviceSongId(path);
    job.progress = 100;
    job.status = 'done';
    songsChanged();
  } catch (e) {
    job.status = 'error';
    job.error = e instanceof Error ? e.message : String(e);
  }
}

/** Whether the folder of a download has its song already. */
async function isStored(folder: string): Promise<boolean> {
  const { files } = await SongStore.list();
  return files.some(({ path }) => path === `${folder}/${folder}.txt`);
}

/** Deletes a folder without a `.txt`; an earlier download's song in it stays. */
async function removeUnfinished(folder: string): Promise<void> {
  if (!(await isStored(folder))) await SongStore.removeFolder({ folder });
}

const folderFor = ({ usdbId, artist, title }: DeviceDownloadRequest): string =>
  songBaseName(artist, title) || `USDB ${usdbId}`;

/** True for a request that may only add a song, when that song is stored already. */
export const wouldReplaceSong = async (request: DeviceDownloadRequest): Promise<boolean> =>
  request.newSongsOnly === true && (await isStored(folderFor(request)));

const nextDownload = () => [...downloads.values()].find(({ job }) => job.status === 'pending');

async function runAll(): Promise<void> {
  const progress = await SongStore.addListener('downloadProgress', ({ jobId, percent }) => {
    const job = downloads.get(jobId)?.job;
    if (job?.status !== 'running') return;
    job.progress = Math.round(LYRICS_DONE + ((AUDIO_DONE - LYRICS_DONE) * percent) / 100);
  });
  for (let next = nextDownload(); next; next = nextDownload()) await run(next);
  await progress.remove();
}

function start(): void {
  running ??= runAll()
    .catch((e: unknown) => log.warn('downloads stopped', e))
    .finally(() => {
      running = null;
      if (nextDownload()) start(); // queued while the last run was ending
    });
}

/**
 * Queues downloads and returns their job ids; a song that is already queued keeps its job. One that
 * may only add a song also joins the job of another USDB entry of that song: its own would fail.
 */
export function addDeviceDownloads(requests: readonly DeviceDownloadRequest[]): string[] {
  const jobIds = requests.map((request) => {
    const { usdbId, artist, title, youtubeUrl, newSongsOnly } = request;
    const safeName = folderFor(request);
    const queued = [...downloads.values()].find(
      ({ job }) =>
        (job.usdbId === usdbId || (newSongsOnly && job.safeName === safeName)) &&
        (job.status === 'pending' || job.status === 'running'),
    );
    if (queued) return queued.job.jobId;
    const job: DeviceDownloadJob = {
      jobId: randomHex(8),
      safeName,
      usdbId,
      artist,
      title,
      videoMode: 'stream',
      status: 'pending',
      progress: 0,
      error: null,
      log: [],
    };
    downloads.set(job.jobId, { job, youtubeUrl, newSongsOnly, cancelled: false });
    return job.jobId;
  });
  start();
  return jobIds;
}

/** Copies: a job goes on changing while the list is on screen. */
export const listDeviceDownloads = (): DeviceDownloadJob[] =>
  [...downloads.values()].map(({ job }) => ({ ...job }));

/** Takes one job, or all, off the list; a running download is cancelled. */
export async function clearDeviceDownloads(jobId?: string): Promise<void> {
  const chosen = [...downloads.values()].filter(({ job }) => !jobId || job.jobId === jobId);
  for (const download of chosen) {
    download.cancelled = true;
    downloads.delete(download.job.jobId);
  }
  const active = chosen.find(({ job }) => job.status === 'running');
  if (active) await SongStore.cancelDownload({ jobId: active.job.jobId });
}

export async function deleteDeviceSong(folder: string): Promise<void> {
  await SongStore.removeFolder({ folder });
  songsChanged();
}
