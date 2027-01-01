import fs from 'node:fs';
import path from 'node:path';
import { serverStateDir } from '../../../core/stateDir';
import type { DownloadJob, SeparatorJob } from '../../../core/types';

/**
 * Download and separator jobs, kept in memory and saved to `melodiq-jobs.json` so a server
 * restart (Watchtower, crash, OOM) does not lose them (#943). Restored by
 * `queueManager.restoreJobQueues()` at plugin start.
 */
export const DOWNLOAD_JOBS = new Map<string, DownloadJob>();
export const SEPARATOR_JOBS = new Map<string, SeparatorJob>();

const JOBS_FILE = 'melodiq-jobs.json';
/** Finished jobs stay listed this long, so a client still sees the result after a restart. */
const FINISHED_TTL_MS = 24 * 60 * 60 * 1000;
/** A job interrupted more often than this is not started again (an OOM would loop forever). */
const MAX_RESTARTS = 2;
/** Only the end of a job's log is saved; yt-dlp and pip print many progress lines. */
const SAVED_LOG_LINES = 50;
/** A job in memory keeps this much of its log (#1528). */
const KEPT_LOG_LINES = 200;
/** Log lines a client gets with a job. */
const SHOWN_LOG_LINES = 30;
const AUTOSAVE_MS = 10_000;

type Job = DownloadJob | SeparatorJob;

interface JobsFile {
  version: 1;
  download: DownloadJob[];
  separator: SeparatorJob[];
}

let autosave: NodeJS.Timeout | null = null;

const jobsFile = (): string => path.join(serverStateDir(), JOBS_FILE);
export const isFinished = (job: Job): boolean => job.status === 'done' || job.status === 'error';
const isExpired = (job: Job, now: number): boolean =>
  isFinished(job) && now - (job.finishedAt ?? now) > FINISHED_TTL_MS;

/** The end of a job's log, for the clients that poll it. */
export const shownLog = (job: Job): string[] => job.log.slice(-SHOWN_LOG_LINES);

const allJobs = (): Job[] => [...DOWNLOAD_JOBS.values(), ...SEPARATOR_JOBS.values()];

/** Drops expired jobs and the start of long logs, so a server that runs for weeks stays small. */
function tidy(jobs: Map<string, Job>, now: number): void {
  for (const [id, job] of jobs) {
    if (isFinished(job) && job.finishedAt === undefined) job.finishedAt = now;
    if (isExpired(job, now)) jobs.delete(id);
    else if (job.log.length > KEPT_LOG_LINES) job.log.splice(0, job.log.length - KEPT_LOG_LINES);
  }
}

const snapshot = <T extends Job>(jobs: Map<string, T>): T[] =>
  [...jobs.values()].map((job) => ({ ...job, log: job.log.slice(-SAVED_LOG_LINES) }));

/** Tidies and writes both job maps (temp file + rename, so a crash never leaves half a file). */
export function persistJobs(now = Date.now()): void {
  tidy(DOWNLOAD_JOBS, now);
  tidy(SEPARATOR_JOBS, now);
  const data: JobsFile = {
    version: 1,
    download: snapshot(DOWNLOAD_JOBS),
    separator: snapshot(SEPARATOR_JOBS),
  };
  const target = jobsFile();
  const tmp = `${target}.${process.pid}.tmp`;
  try {
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(tmp, JSON.stringify(data), 'utf-8');
    fs.renameSync(tmp, target);
  } catch (e) {
    console.error('[Jobs] Failed to save job queues:', e instanceof Error ? e.message : e);
  }
  // progress and log of a running job are saved every few seconds as well, and an idle server
  // forgets jobs once they expire
  autosave ??= setInterval(() => {
    if (allJobs().some((j) => j.status === 'running' || isExpired(j, Date.now()))) persistJobs();
  }, AUTOSAVE_MS).unref();
}

const isJobList = (value: unknown): value is Record<string, unknown>[] =>
  Array.isArray(value) && value.every((j) => j && typeof j === 'object');

const isJob = (j: Record<string, unknown>): boolean =>
  typeof j.jobId === 'string' &&
  ['pending', 'running', 'done', 'error'].includes(j.status as string) &&
  Array.isArray(j.log);

/** The saved jobs, without expired finished ones; empty when there is no (valid) file. */
export function loadPersistedJobs(now = Date.now()): {
  download: DownloadJob[];
  separator: SeparatorJob[];
} {
  let raw: Partial<JobsFile>;
  try {
    raw = JSON.parse(fs.readFileSync(jobsFile(), 'utf-8')) as Partial<JobsFile>;
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== 'ENOENT')
      console.warn('[Jobs] Ignoring unreadable', JOBS_FILE, e instanceof Error ? e.message : e);
    return { download: [], separator: [] };
  }
  const valid = <T extends Job>(list: unknown): T[] =>
    isJobList(list) ? (list.filter(isJob) as unknown as T[]).filter((j) => !isExpired(j, now)) : [];
  return {
    download: valid<DownloadJob>(raw.download),
    separator: valid<SeparatorJob>(raw.separator),
  };
}

/** The job ended with an error before it ran. */
export function endedJob<T extends Job>(job: T, error: string, now = Date.now()): T {
  return { ...job, status: 'error', error, finishedAt: now, log: [...job.log, `❌ ${error}`] };
}

/**
 * A saved job as it continues after a restart: a job that was running starts again from the
 * beginning, unless restarts interrupted it more than `MAX_RESTARTS` times — then it is an error
 * the user can retry by hand. Pending and finished jobs are unchanged.
 */
export function resumeJob<T extends Job>(job: T, now = Date.now()): T {
  if (job.status !== 'running') return job;
  const restarts = (job.restarts ?? 0) + 1;
  if (restarts > MAX_RESTARTS) {
    const error = `Interrupted by a server restart ${restarts} times; not started again.`;
    return endedJob({ ...job, restarts }, error, now);
  }
  return {
    ...job,
    restarts,
    status: 'pending',
    progress: 0,
    error: null,
    log: [...job.log, '⚠️ Interrupted by a server restart – starting again.'],
  };
}
