const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// npm test gives every test file its own CONFIG_PATH; melodiq-jobs.json is saved next to it
const jobsFile = path.join(path.dirname(process.env.CONFIG_PATH), 'melodiq-jobs.json');
const readJobsFile = () => JSON.parse(fs.readFileSync(jobsFile, 'utf-8'));

const downloadJob = (jobId, status, extra = {}) => ({
  jobId,
  usdbId: null,
  artist: 'Band',
  title: jobId,
  videoMode: 'none',
  youtubeUrl: 'https://youtu.be/xxxxxxxxxxx',
  targetDir: null,
  safeName: null,
  skipAudio: false,
  audioFile: null,
  songId: null,
  autoSeparate: false,
  status,
  progress: status === 'running' ? 40 : 0,
  log: ['earlier line'],
  error: null,
  ...extra,
});

test('Download and separator job queues survive a server restart (#943)', async (t) => {
  const { serverConfig } = require('../dist/config.js');
  const queue = require('../dist/plugins/melodiq/services/queueManager.js');
  const { resumeJob } = require('../dist/plugins/melodiq/services/jobStore.js');

  // a yt-dlp stub first in PATH: every call succeeds
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-jobs-'));
  const bin = path.join(tmp, 'bin');
  const library = path.join(tmp, 'library');
  fs.mkdirSync(bin);
  fs.mkdirSync(library);
  fs.copyFileSync(path.join(__dirname, '../test-support/yt-dlp.sh'), path.join(bin, 'yt-dlp'));
  const before = {
    PATH: process.env.PATH,
    autoVocalSeparation: serverConfig.autoVocalSeparation,
    downloadDir: serverConfig.downloadDir,
  };
  process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;
  serverConfig.autoVocalSeparation = false;
  serverConfig.downloadDir = library;
  t.after(() => {
    process.env.PATH = before.PATH;
    serverConfig.autoVocalSeparation = before.autoVocalSeparation;
    serverConfig.downloadDir = before.downloadDir;
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  /** Resolves once the download job is finished; its status. */
  const finished = async (jobId) => {
    for (;;) {
      const job = queue.getDownloadJob(jobId);
      if (job.status === 'done' || job.status === 'error') return job;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  };

  await t.test('resumeJob: a running job starts over, a third interruption is an error', () => {
    const pending = downloadJob('p', 'pending');
    assert.strictEqual(resumeJob(pending), pending);
    const again = resumeJob(downloadJob('r', 'running'));
    assert.strictEqual(again.status, 'pending');
    assert.strictEqual(again.progress, 0);
    assert.strictEqual(again.restarts, 1);
    assert.match(again.log.at(-1), /Interrupted by a server restart/);
    const looping = resumeJob(downloadJob('r', 'running', { restarts: 2 }), 1000);
    assert.strictEqual(looping.status, 'error');
    assert.match(looping.error, /Interrupted by a server restart 3 times/);
    assert.strictEqual(looping.finishedAt, 1000);
  });

  // the queue as a server left it when it stopped during the download of "Band - running"
  const songDir = path.join(library, 'Band - running');
  fs.mkdirSync(songDir);
  const partial = [
    'Band - running.m4a.part',
    'Band - running.m4a.ytdl',
    'Band - running.m4a.part-Frag3',
    'Band - running.temp.m4a',
    'Band - running.f140.m4a',
    'Band - running.f137.mp4.part',
  ];
  const kept = ['Band - running-cover.jpg', 'Other - Song.m4a.part'];
  for (const f of [...partial, ...kept]) fs.writeFileSync(path.join(songDir, f), 'x');
  const partialDir = (dir) => {
    fs.mkdirSync(path.join(dir, '.download'));
    fs.writeFileSync(path.join(dir, '.download', 'video.mp4.part'), 'x');
  };
  partialDir(songDir);
  // the job interrupted a third time is not started again, but its partial file goes as well
  const loopingDir = path.join(library, 'Band - looping');
  fs.mkdirSync(loopingDir);
  fs.writeFileSync(path.join(loopingDir, 'Band - looping.m4a.part'), 'x');
  partialDir(loopingDir);
  const givenUpDir = path.join(library, 'Band - given up');
  fs.mkdirSync(givenUpDir);
  const now = Date.now();
  fs.writeFileSync(
    jobsFile,
    JSON.stringify({
      version: 1,
      download: [
        downloadJob('pending', 'pending'),
        downloadJob('running', 'running'),
        downloadJob('looping', 'running', { restarts: 2 }),
        downloadJob('done', 'done', { progress: 100, finishedAt: now - 60_000 }),
        downloadJob('expired', 'done', { finishedAt: now - 2 * 24 * 60 * 60 * 1000 }),
        { jobId: 42, status: 'bogus' },
      ],
      separator: [
        {
          jobId: 'sep',
          type: 'full-sync',
          songId: 's1',
          songDir: path.join(library, 'missing'),
          audioFile: 'a.m4a',
          txtFile: 'a.txt',
          safeName: 'a',
          status: 'running',
          progress: 30,
          log: [],
          error: null,
        },
        {
          jobId: 'sep-given-up',
          type: 'separate',
          songId: 's2',
          songDir: givenUpDir,
          audioFile: 'b.m4a',
          txtFile: 'b.txt',
          safeName: 'b',
          status: 'running',
          progress: 50,
          log: [],
          error: null,
          restarts: 2,
        },
      ],
    }),
  );

  await t.test(
    'restoring lists the saved jobs and queues pending and interrupted ones',
    async () => {
      assert.deepStrictEqual(queue.restoreJobQueues(), { download: 4, separator: 2 });
      const ids = queue.getDownloadJobsList().map((j) => j.jobId);
      assert.deepStrictEqual(ids.sort(), ['done', 'looping', 'pending', 'running']);

      const pending = await finished('pending');
      assert.strictEqual(pending.status, 'done', pending.error);
      const running = await finished('running');
      assert.strictEqual(running.status, 'done', running.error);
      assert.strictEqual(running.restarts, 1);
      assert.match(running.log.join('\n'), /Interrupted by a server restart – starting again/);
      assert.strictEqual(queue.getDownloadJob('looping').status, 'error');
      assert.strictEqual(queue.getDownloadJob('done').status, 'done');

      // the separator job ran again and failed on its own (no such folder)
      for (;;) {
        const sep = queue.getSeparatorJob('sep');
        if (sep.status === 'error') break;
        assert.notStrictEqual(sep.status, 'done');
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      assert.match(queue.getSeparatorJob('sep').error, /Text file not found/);
    },
  );

  await t.test('a separation given up after restarts marks its song for a retry (#944)', () => {
    const job = queue.getSeparatorJob('sep-given-up');
    assert.strictEqual(job.status, 'error');
    assert.strictEqual(job.failure.reason, 'failed');
    assert.match(job.failure.message, /Interrupted by a server restart 3 times/);
    const mark = JSON.parse(
      fs.readFileSync(path.join(givenUpDir, '.separation-failure.json'), 'utf-8'),
    );
    assert.strictEqual(mark.message, job.failure.message);
  });

  await t.test('interrupted downloads removed their partial files, nothing else', () => {
    // song.json: the finished download stored where it fetched the song from (Q41)
    assert.deepStrictEqual(
      fs.readdirSync(songDir).sort(),
      [...kept, 'Band - running.m4a', 'Band - running.txt', 'song.json'].sort(),
    );
    const { source } = JSON.parse(fs.readFileSync(path.join(songDir, 'song.json'), 'utf-8'));
    assert.match(source.youtubeUrl, /^https?:\/\//);
    assert.match(queue.getDownloadJob('running').log.join('\n'), /Removed partial files/);
    assert.deepStrictEqual(fs.readdirSync(loopingDir), []);
  });

  await t.test('the saved file follows the jobs; a second restore adds nothing', () => {
    const saved = readJobsFile();
    const status = Object.fromEntries(saved.download.map((j) => [j.jobId, j.status]));
    assert.deepStrictEqual(status, {
      pending: 'done',
      running: 'done',
      looping: 'error',
      done: 'done',
    });
    assert.ok(saved.download.every((j) => typeof j.finishedAt === 'number'));
    assert.ok(saved.separator.every((j) => j.status === 'error'));
    assert.ok(saved.separator.find((j) => j.jobId === 'sep-given-up').failure);
    assert.deepStrictEqual(queue.restoreJobQueues(), { download: 0, separator: 0 });
  });

  await t.test('a new job is saved as soon as it is queued; clearing removes it', async () => {
    const {
      jobIds: [jobId],
    } = queue.addDownloadJobs({
      artist: 'New',
      title: 'Song',
      youtubeUrl: 'https://youtu.be/yyyyyyyyyyy',
    });
    assert.ok(readJobsFile().download.some((j) => j.jobId === jobId));
    await finished(jobId);
    queue.clearDownloadJobs();
    assert.deepStrictEqual(readJobsFile().download, []);
  });
});
