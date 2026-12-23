/**
 * Songs that wait for their download [ID: LOGIC-MELODIQ-DOWNLOAD-PLACEHOLDERS] (#1297)
 *
 * A song from the online search is queued as a placeholder (`isDownloading`, `jobId`) until the
 * server has it. The download ends in a library song, or the placeholder has to go.
 */
import type { SongMeta } from '../db';
import type { DownloadJob } from '../hooks/useDownloads';

/** A placeholder whose download will not end in a song. */
export interface FailedDownload {
  song: SongMeta;
  /** `error`: the job failed; `lost`: the server does not know it; `not_found`: done without a song. */
  kind: 'error' | 'lost' | 'not_found';
  /** The server's error text, only with `error`. */
  error?: string | null;
}

/** The placeholders among the songs (queue, song on the wait screen), one per job. */
export function waitingDownloads(
  songs: readonly (SongMeta | null | undefined)[],
): Map<string, SongMeta> {
  const waiting = new Map<string, SongMeta>();
  for (const song of songs) {
    if (song?.isDownloading && song.jobId) waiting.set(song.jobId, song);
  }
  return waiting;
}

/** Placeholders whose download job (not a separation) ended with an error. */
export function erroredDownloads(
  waiting: ReadonlyMap<string, SongMeta>,
  jobs: readonly DownloadJob[],
): FailedDownload[] {
  return jobs.flatMap((job) => {
    const song = job.status === 'error' && job.type !== 'separate' && waiting.get(job.jobId);
    return song ? [{ song, kind: 'error' as const, error: job.error }] : [];
  });
}

const sameText = (a = '', b = '') => a.toLowerCase() === b.toLowerCase();

/** The library song a job produced: by the id the server names, else by title and artist. */
export function findJobSong(
  library: readonly SongMeta[],
  job: { songId?: string | null; title?: string; artist?: string },
): SongMeta | undefined {
  return (
    (job.songId ? library.find((s) => s.id === job.songId) : undefined) ??
    library.find((s) => sameText(s.title, job.title) && sameText(s.artist, job.artist))
  );
}

const MAX_REASON = 120;

/** The readable part of a job error: yt-dlp's last `ERROR:` line without extractor and video id. */
export function shortDownloadError(error: string | null | undefined): string {
  const lines = (error ?? '').split('\n').map((line) => line.trim());
  const ytDlp = lines.filter((line) => line.includes('ERROR:')).at(-1);
  const text = ytDlp
    ? ytDlp.replace(/^.*ERROR:\s*(\[[^\]]+\]\s*)?([\w-]+:\s+)?/, '')
    : (lines.find(Boolean) ?? '');
  return text.length > MAX_REASON ? `${text.slice(0, MAX_REASON - 1).trimEnd()}…` : text;
}
