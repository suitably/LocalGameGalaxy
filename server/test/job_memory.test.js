const test = require('node:test');
const assert = require('node:assert');

const HOUR = 60 * 60 * 1000;

test('Finished jobs and long logs do not pile up in memory (#1528)', async (t) => {
  const store = require('../dist/plugins/melodiq/services/jobStore.js');
  const queue = require('../dist/plugins/melodiq/services/queueManager.js');
  const { DOWNLOAD_JOBS, SEPARATOR_JOBS, persistJobs } = store;
  const now = Date.now();
  const add = (jobs, jobId, status, extra = {}) =>
    jobs.set(jobId, { jobId, status, progress: 0, log: [], error: null, ...extra });
  t.beforeEach(() => {
    DOWNLOAD_JOBS.clear();
    SEPARATOR_JOBS.clear();
  });

  await t.test('a finished job leaves after a day', () => {
    for (const jobs of [DOWNLOAD_JOBS, SEPARATOR_JOBS]) {
      add(jobs, 'old', 'done', { finishedAt: now - 25 * HOUR });
      add(jobs, 'recent', 'error', { finishedAt: now - 23 * HOUR });
      add(jobs, 'just', 'done');
      add(jobs, 'running', 'running');
      add(jobs, 'waiting', 'pending');
    }
    persistJobs(now);
    for (const jobs of [DOWNLOAD_JOBS, SEPARATOR_JOBS]) {
      assert.deepStrictEqual([...jobs.keys()], ['recent', 'just', 'running', 'waiting']);
      assert.strictEqual(jobs.get('just').finishedAt, now);
    }
  });

  await t.test('a job keeps the end of its log, the lists show its last lines', () => {
    const log = Array.from({ length: 5000 }, (_, i) => `line ${i}`);
    add(DOWNLOAD_JOBS, 'd', 'running', { log: [...log] });
    add(SEPARATOR_JOBS, 's', 'running', { log: [...log] });
    persistJobs(now);
    for (const job of [DOWNLOAD_JOBS.get('d'), SEPARATOR_JOBS.get('s')]) {
      assert.deepStrictEqual(job.log, log.slice(-200));
    }
    for (const list of [queue.getDownloadJobsList(), queue.getSeparatorJobsList()]) {
      assert.deepStrictEqual(list[0].log, log.slice(-30));
    }
  });
});
