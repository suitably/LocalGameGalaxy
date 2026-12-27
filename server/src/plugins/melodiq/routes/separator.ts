import { Hono } from 'hono';
import {
  checkSeparatorInstalled,
  addSeparatorInstallJob,
  getSeparatorJobsList,
  getSeparatorJob,
  clearSeparatorJobs,
  addSeparatorJobs,
} from '../services/queueManager';
import { JOB_CANCEL_DENIED, mayRemoveJob } from '../services/jobOwner';
import type { SeparatorJobRequest } from '../services/separatorRequest';
import { getRequester, hasPermission, requireMasterToken } from '../../../core/auth';
import { readJsonObjectList } from '../../../utils/body';
import type { HonoEnv } from '../../../core/types';

export const separatorRouter = new Hono<HonoEnv>();

// GET /api/separator/status — Installation status
separatorRouter.get('/api/separator/status', async (c) => {
  try {
    const isInstalled = await checkSeparatorInstalled();
    return c.json({ installed: isInstalled });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return c.json({ error: msg }, 500);
  }
});

// POST /api/separator/install — Install Python deps (changes the host, so not for guest keys)
separatorRouter.post('/api/separator/install', requireMasterToken, async (c) => {
  try {
    const isInstalled = await checkSeparatorInstalled();
    if (isInstalled) {
      return c.json({ success: true, message: 'Already installed' });
    }
    const jobId = addSeparatorInstallJob();
    return c.json({ jobId });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return c.json({ error: msg }, 500);
  }
});

// GET /api/separator/jobs — List separator jobs
separatorRouter.get('/api/separator/jobs', (c) => {
  return c.json(getSeparatorJobsList());
});

// GET /api/separator/status/:jobId — Single job status
separatorRouter.get('/api/separator/status/:jobId', (c) => {
  const jobId = c.req.param('jobId');
  const job = getSeparatorJob(jobId);
  if (!job) return c.json({ error: 'Job not found' }, 404);
  return c.json({
    status: job.status,
    progress: job.progress,
    log: job.log.slice(-30),
    error: job.error,
  });
});

// DELETE /api/separator/jobs/:jobId? — Clear finished jobs or cancel one, which only its key
// and management rights may (#2236)
separatorRouter.delete('/api/separator/jobs/:jobId?', (c) => {
  try {
    const jobId = c.req.param('jobId');
    if (jobId && !mayRemoveJob(c, getSeparatorJob(jobId))) {
      return c.json({ error: JOB_CANCEL_DENIED }, 403);
    }
    clearSeparatorJobs(jobId);
    return c.json({ success: true });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return c.json({ error: msg }, 500);
  }
});

// POST /api/separator/job — Create separation or full-sync job; any key, but only a first separation
// goes without the right to edit songs (#2232)
separatorRouter.post('/api/separator/job', async (c) => {
  try {
    const requests = await readJsonObjectList<SeparatorJobRequest>(c);
    const mayEditSongs = hasPermission(c, 'allowSongEditing');
    const { jobIds, refused } = addSeparatorJobs(requests, {
      mayEditSongs,
      requestedBy: getRequester(c).id,
    });
    if (jobIds.length === 0) {
      if (refused.length > 0) return c.json({ error: refused[0].error }, 403);
      return c.json({ error: 'No valid jobs provided' }, 400);
    }
    return c.json({ jobIds, ...(refused.length > 0 ? { refused } : {}) });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return c.json({ error: msg }, 500);
  }
});
