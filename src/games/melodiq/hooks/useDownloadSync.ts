import { useEffect, useRef } from 'react';
import { melodiqFetch } from '../api/melodiqFetch';
import type { SongMeta } from '../db';
import {
  erroredDownloads,
  findJobSong,
  waitingDownloads,
  type FailedDownload,
} from '../logic/downloadPlaceholders';
import type { DownloadJob } from './useDownloads';
import type { QueueItem } from './queueContext';

interface UseDownloadSyncProps {
  isClient: boolean;
  jobs: DownloadJob[];
  queue: QueueItem[];
  /** Reloads the library and hands back the server's songs; undefined when it did not answer. */
  refreshSongs: () => Promise<SongMeta[] | undefined>;
  replaceItem: (id: string, song: SongMeta) => void;
  selectedSong?: SongMeta | null;
  onCurrentSongDownloaded: (realSong: SongMeta) => void;
  /** Placeholders in the queue or on the wait screen that will never become a song. */
  onDownloadsFailed: (failures: FailedDownload[]) => void;
}

/** A finished job's song may be missing from the library this often (scan), then it never comes. */
const MAX_LIBRARY_RETRIES = 3;

/** Whether the server says it has no such job; no answer (offline) says nothing. */
async function isUnknownJob(jobId: string): Promise<boolean> {
  try {
    await melodiqFetch(`/api/usdb/status/${encodeURIComponent(jobId)}`);
    return false;
  } catch (e) {
    return e instanceof Error && e.message === 'Job not found';
  }
}

/**
 * Follows the server's jobs (a new `jobs` list per poll) for the songs waiting for a download:
 * swaps a placeholder for its library song, or reports it when the download failed (#1297).
 */
export const useDownloadSync = (props: UseDownloadSyncProps) => {
  const { isClient, jobs, refreshSongs } = props;
  const lastProcessedJobs = useRef<Set<string>>(new Set());
  const retryCounts = useRef<Map<string, number>>(new Map());
  // Jobs a check is busy with: a job list that comes meanwhile must not count or report them twice
  const checking = useRef<Set<string>>(new Set());
  const askingFor = useRef<Set<string>>(new Set());
  // The checks below wait for the server; what they then change must be the queue of that moment
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });

  useEffect(() => {
    const waiting = () => {
      const { queue, selectedSong } = latest.current;
      return waitingDownloads([...queue.map((item) => item.song), selectedSong]);
    };

    const swap = (jobId: string, realSong: SongMeta) => {
      const { queue, replaceItem, selectedSong, onCurrentSongDownloaded } = latest.current;
      queue
        .filter((q) => q.song.isDownloading && q.song.jobId === jobId)
        .forEach((q) => replaceItem(q.id, realSong));
      if (selectedSong?.isDownloading && selectedSong.jobId === jobId) {
        onCurrentSongDownloaded(realSong);
      }
    };

    const report = (failures: FailedDownload[]) => {
      if (failures.length > 0) latest.current.onDownloadsFailed(failures);
    };

    const checkFinished = async () => {
      const stillWaiting = waiting();
      const finished = jobs.filter(
        // a failed separation changes the song too: the server marks it for a retry (#944)
        (j) =>
          (j.status === 'done' || (j.status === 'error' && j.type === 'separate')) &&
          !checking.current.has(j.jobId) &&
          (!lastProcessedJobs.current.has(j.jobId) || stillWaiting.has(j.jobId)),
      );
      if (finished.length === 0) return;

      finished.forEach((job) => checking.current.add(job.jobId));
      try {
        // Wait briefly for scan
        await new Promise((r) => setTimeout(r, 1000));
        const freshSongs = await refreshSongs();

        if (isClient) {
          finished.forEach((job) => lastProcessedJobs.current.add(job.jobId));
          return;
        }

        // No answer: the next job list tries again
        if (!freshSongs) return;
        const failures: FailedDownload[] = [];
        for (const job of finished) {
          const realSong = findJobSong(freshSongs, job);
          if (realSong) {
            lastProcessedJobs.current.add(job.jobId);
            swap(job.jobId, realSong);
            continue;
          }
          const count = (retryCounts.current.get(job.jobId) || 0) + 1;
          retryCounts.current.set(job.jobId, count);
          if (count <= MAX_LIBRARY_RETRIES) continue;
          lastProcessedJobs.current.add(job.jobId);
          const song = waiting().get(job.jobId);
          if (song) failures.push({ song, kind: 'not_found' });
        }
        report(failures);
      } catch (e) {
        console.error('Failed to swap dummy song', e);
      } finally {
        finished.forEach((job) => checking.current.delete(job.jobId));
      }
    };

    // The server forgets jobs (cleared list, lost state, another server). A job list can be older
    // than a new download, so the server is asked about the job itself.
    const checkLost = async () => {
      const listed = new Set(jobs.map((j) => j.jobId));
      const missing = [...waiting().keys()].filter(
        (jobId) => !listed.has(jobId) && !askingFor.current.has(jobId),
      );
      if (missing.length === 0) return;
      missing.forEach((jobId) => askingFor.current.add(jobId));
      try {
        const unknown = await Promise.all(missing.map(isUnknownJob));
        const lost = missing.filter((_, i) => unknown[i]);
        if (lost.length === 0) return;
        const songs = await refreshSongs();
        if (!songs) return;
        const failures: FailedDownload[] = [];
        const nowWaiting = waiting();
        for (const jobId of lost) {
          const song = nowWaiting.get(jobId);
          const realSong = song && findJobSong(songs, song);
          if (realSong) swap(jobId, realSong);
          else if (song) failures.push({ song, kind: 'lost' });
        }
        report(failures);
      } catch (e) {
        console.error('Failed to check lost downloads', e);
      } finally {
        missing.forEach((jobId) => askingFor.current.delete(jobId));
      }
    };

    if (!isClient) {
      report(erroredDownloads(waiting(), jobs));
      void checkLost();
    }
    void checkFinished();
  }, [jobs, isClient, refreshSongs]);
};
