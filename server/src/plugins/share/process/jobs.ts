import path from 'node:path';
import type { SeparatorJob, Song } from '../../../core/types';
// Paths from `src/`: the client's cross-game lint rule matches `../melodiq/**` by name.
import { SEPARATOR_JOBS, isFinished } from '../../../plugins/melodiq/services/jobStore';
import {
  addSeparatorJobs,
  clearSeparatorJobs,
} from '../../../plugins/melodiq/services/queueManager';

/** The separation jobs of a request: the runner of `/api/separator/job`, no second one. */

/** `requestedBy` of a job made for a remembered device: only management rights cancel it here. */
const PREFIX = 'share:';

/** A separation of this song that waits or runs, whoever asked for it. */
export const openJobFor = (song: Song): SeparatorJob | undefined =>
  [...SEPARATOR_JOBS.values()].find(
    (job) =>
      job.type === 'separate' &&
      !isFinished(job) &&
      job.songDir !== undefined &&
      path.resolve(job.songDir) === path.resolve(song.folder) &&
      job.txtFile === path.basename(song.txtPath),
  );

/** Queues a first separation; null when the job is refused (no audio, outside the library). */
export function queueSeparation(song: Song, grantId: string): string | null {
  const { jobIds } = addSeparatorJobs([{ songId: song.id }], {
    requestedBy: `${PREFIX}${grantId}`,
  });
  return jobIds[0] ?? null;
}

/** Stops a job made for a remembered device; a job the owner started goes on. */
export function cancelSeparation(jobId: string): void {
  const job = SEPARATOR_JOBS.get(jobId);
  if (job && !isFinished(job) && job.requestedBy?.startsWith(PREFIX)) clearSeparatorJobs(jobId);
}
