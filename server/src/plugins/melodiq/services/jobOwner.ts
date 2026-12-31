import type { Context } from 'hono';
import { getRequester, hasPermission } from '../../../core/auth';
import type { DownloadJob, HonoEnv, SeparatorJob } from '../../../core/types';
import { isFinished } from './jobStore';

/**
 * Who may cancel a job (#2236): the key that queued it, and management rights. The installation and
 * jobs saved by an older server name no key, so only management rights cancel them
 * [ID: SERVER-MELODIQ-JOB-OWNER]
 */

export const JOB_CANCEL_DENIED =
  'Permission denied: only the key that started a job, or one with management rights, can cancel it';

/** True when the caller may take the job off the list; a finished or unknown one is free to all. */
export function mayRemoveJob(c: Context<HonoEnv>, job: DownloadJob | SeparatorJob | null): boolean {
  if (!job || isFinished(job) || hasPermission(c, 'allowManagement')) return true;
  return job.requestedBy !== undefined && job.requestedBy === getRequester(c).id;
}
