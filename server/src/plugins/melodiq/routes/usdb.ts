import { Hono } from 'hono';
import { searchUsdb, UsdbLoginRequired, UsdbUnavailable } from '../services/usdb';
import { mergeUsdbResults, songQueryFilters } from '../services/usdbHtml';
import {
  addDownloadJobs,
  getDownloadJobsList,
  getDownloadJob,
  clearDownloadJobs,
} from '../services/queueManager';
import type { DownloadJobRequest } from '../services/downloadRequest';
import { SONG_EXISTS } from '../services/existingSong';
import { JOB_CANCEL_DENIED, mayRemoveJob } from '../services/jobOwner';
import { ensureYtDlp, isYtDlpInstalled, spawnYtDlp, YtDlpMissingError } from '../services/ytdlp';
import { getRequester, hasPermission } from '../../../core/auth';
import { readJsonObjectList } from '../../../utils/body';
import { clampInt } from '../../../utils/helpers';
import type { HonoEnv } from '../../../core/types';

export const usdbRouter = new Hono<HonoEnv>();

// GET /api/usdb/search — USDB song search
usdbRouter.get('/api/usdb/search', async (c) => {
  const {
    q,
    title,
    artist,
    edition,
    language,
    genre,
    year,
    creator,
    limit,
    order,
    direction,
    golden,
    sc,
    offset,
  } = c.req.query();

  try {
    if (q) {
      const lists = songQueryFilters(q).map((filters) => searchUsdb({ ...filters, limit, offset }));
      return c.json(mergeUsdbResults(await Promise.all(lists)));
    }

    if (
      !title &&
      !artist &&
      !edition &&
      !language &&
      !genre &&
      !year &&
      !creator &&
      golden !== '1' &&
      sc !== '1'
    ) {
      return c.json({ songs: [], totalResults: 0, totalPages: 0 });
    }

    const results = await searchUsdb({
      title,
      artist,
      edition,
      language,
      genre,
      year,
      creator,
      limit,
      order,
      direction,
      golden,
      sc,
      offset,
    });
    return c.json(results);
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    // The app opens the USDB settings on this code; never tell it by the text.
    if (e instanceof UsdbLoginRequired) {
      return c.json({ error: msg, code: 'usdb_login_required' }, 409);
    }
    return c.json({ error: msg }, e instanceof UsdbUnavailable ? 502 : 500);
  }
});

// POST /api/usdb/download — Start download jobs; any key, but a download that would change a song
// that is there already takes the right to edit songs (#2227)
usdbRouter.post('/api/usdb/download', async (c) => {
  try {
    const mayInstallTools = c.get('isMasterToken') === true;
    if (!mayInstallTools && !(await isYtDlpInstalled())) {
      return c.json({ error: new YtDlpMissingError().message }, 503);
    }
    const requests = await readJsonObjectList<DownloadJobRequest>(c);
    const mayEditSongs = hasPermission(c, 'allowSongEditing');
    const { jobIds, refused } = addDownloadJobs(requests, {
      mayInstallTools,
      mayEditSongs,
      requestedBy: getRequester(c).id,
    });
    if (jobIds.length === 0) {
      const error = refused[0]?.error ?? 'No valid jobs provided';
      return c.json({ error }, error === SONG_EXISTS ? 403 : 400);
    }
    return c.json({ jobIds, ...(refused.length > 0 ? { refused } : {}) });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return c.json({ error: msg }, 500);
  }
});

// GET /api/usdb/jobs — List download jobs
usdbRouter.get('/api/usdb/jobs', (c) => {
  return c.json(getDownloadJobsList());
});

// GET /api/usdb/status/:jobId — Single download job status
usdbRouter.get('/api/usdb/status/:jobId', (c) => {
  const jobId = c.req.param('jobId');
  const job = getDownloadJob(jobId);
  if (!job) return c.json({ error: 'Job not found' }, 404);
  return c.json({
    status: job.status,
    progress: job.progress,
    log: job.log.slice(-30),
    error: job.error,
    // set once done: the indexed song (Melodiq Notes opens it for alignment)
    songId: job.songId,
  });
});

// DELETE /api/usdb/jobs/:jobId? — Clear finished jobs or cancel one, which only its key
// and management rights may (#2236)
usdbRouter.delete('/api/usdb/jobs/:jobId?', (c) => {
  try {
    const jobId = c.req.param('jobId');
    if (jobId && !mayRemoveJob(c, getDownloadJob(jobId))) {
      return c.json({ error: JOB_CANCEL_DENIED }, 403);
    }
    clearDownloadJobs(jobId);
    return c.json({ success: true });
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : String(e);
    return c.json({ error: msg }, 500);
  }
});

interface YouTubeSearchResult {
  id: string;
  title: string;
  duration: number;
  duration_string: string;
  uploader: string;
  url: string;
  thumbnail: string;
}

// GET /api/youtube/search — Search YouTube via yt-dlp
usdbRouter.get('/api/youtube/search', async (c) => {
  const query = c.req.query('q');
  if (!query) return c.json({ error: 'Missing search query' }, 400);

  try {
    const mockJob = { log: [], mayInstallTools: c.get('isMasterToken') === true };
    const ytBin = await ensureYtDlp(mockJob);

    // yt-dlp asks YouTube once per result
    const searchLimit = clampInt(c.req.query('limit'), 5, 1, 25);
    const ytOut = await spawnYtDlp(ytBin, [
      '--dump-json',
      '--no-playlist',
      '--',
      `ytsearch${searchLimit}:${query}`,
    ]);

    const lines = ytOut.split('\n').filter((l) => l.trim() !== '');
    const results: YouTubeSearchResult[] = [];

    for (const line of lines) {
      try {
        const data = JSON.parse(line);
        results.push({
          id: data.id,
          title: data.title,
          duration: data.duration,
          duration_string: data.duration_string,
          uploader: data.uploader,
          url: data.webpage_url,
          thumbnail: data.thumbnail,
        });
      } catch {
        // ignore line parse error
      }
    }

    return c.json(results);
  } catch (e: unknown) {
    if (e instanceof YtDlpMissingError) return c.json({ error: e.message }, 503);
    const msg = e instanceof Error ? e.message : String(e);
    console.error('[YouTube Search] Failed:', msg);
    return c.json({ error: `Failed to search YouTube: ${msg}` }, 500);
  }
});
