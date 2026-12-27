const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const jobsFile = path.join(path.dirname(process.env.CONFIG_PATH), 'melodiq-jobs.json');

/** Jobs and lyrics only touch files in the library and the download folder (#1281). */
test('jobs stay in the library folders; lyrics must be text (#1281)', async (t) => {
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const queue = require('../dist/plugins/melodiq/services/queueManager.js');
  const { addOrUpdateSongInCache } = require('../dist/plugins/melodiq/services/scanner.js');

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-folders-'));
  const [bin, library, downloads, outside] = ['bin', 'library', 'downloads', 'outside'].map((d) =>
    path.join(tmp, d),
  );
  const songDir = path.join(library, 'Band - Song');
  for (const dir of [bin, downloads, outside, songDir]) fs.mkdirSync(dir, { recursive: true });
  const LYRICS = '#TITLE:Song\n#ARTIST:Band\n#MP3:Band - Song.mp3\n: 0 4 60 La\nE\n';
  const txtPath = path.join(songDir, 'Band - Song.txt');
  for (const dir of [songDir, outside]) {
    fs.writeFileSync(path.join(dir, 'Band - Song.txt'), LYRICS);
    fs.writeFileSync(path.join(dir, 'Band - Song.mp3'), 'audio');
  }
  fs.symlinkSync(outside, path.join(library, 'link'));
  // stubs first in PATH: downloads succeed, a separation fails at once
  fs.copyFileSync(path.join(__dirname, '../test-support/yt-dlp.sh'), path.join(bin, 'yt-dlp'));
  fs.writeFileSync(path.join(bin, 'audio-separator'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  const before = { PATH: process.env.PATH, downloadDir: serverConfig.downloadDir };
  process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;
  serverConfig.addDirectory(library);
  serverConfig.downloadDir = downloads;
  serverConfig.autoVocalSeparation = false;
  t.after(() => {
    process.env.PATH = before.PATH;
    serverConfig.downloadDir = before.downloadDir;
    serverConfig.removeDirectory(library);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  const app = await createGalaxyServer({ port: 0, activePlugins: ['melodiq'] });
  const song = await addOrUpdateSongInCache(txtPath);
  const send = (method, url, body) =>
    app.request(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${serverConfig.token}`,
      },
      body: JSON.stringify(body),
    });
  const outsideBefore = fs.readdirSync(outside).sort();
  const nothingOutside = () => {
    assert.deepStrictEqual(fs.readdirSync(outside).sort(), outsideBefore);
    assert.strictEqual(fs.readFileSync(path.join(outside, 'Band - Song.txt'), 'utf-8'), LYRICS);
  };
  const finished = async (get, jobId) => {
    for (;;) {
      const job = get(jobId);
      if (job.status === 'done' || job.status === 'error') return job;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  };
  const refused = async (url, body) => {
    const res = await send('POST', url, body);
    const answer = await res.json();
    // a job that was queued all the same has to end before the folder is checked
    for (const id of answer.jobIds ?? []) {
      await finished(url.includes('usdb') ? queue.getDownloadJob : queue.getSeparatorJob, id);
    }
    assert.strictEqual(res.status, 400);
    assert.deepStrictEqual(answer, { error: 'No valid jobs provided' });
    nothingOutside();
  };

  const separation = {
    songId: 'x',
    songDir,
    audioFile: 'Band - Song.mp3',
    txtFile: 'Band - Song.txt',
  };
  const up = path.join('..', '..', 'outside');
  for (const [name, fields] of [
    ['a folder outside', { songDir: outside }],
    ['a folder outside, for a known song', { songId: song.id, songDir: outside }],
    ['a link that leads outside', { songDir: path.join(library, 'link') }],
    ['an audio file outside', { audioFile: path.join(up, 'Band - Song.mp3') }],
    ['a .txt outside', { txtFile: path.join(up, 'Band - Song.txt') }],
    ['a vocals file outside', { vocalsFile: path.join(up, 'Band - Song.mp3') }],
    ['a folder that is not text', { songDir: [songDir] }],
  ]) {
    await t.test(`POST /api/separator/job refuses ${name}`, () =>
      refused('/api/separator/job', { ...separation, ...fields }),
    );
  }

  const download = { artist: 'Band', title: 'New', youtubeUrl: 'https://youtu.be/xxxxxxxxxxx' };
  for (const [name, fields] of [
    ['a folder outside', { targetDir: outside }],
    ['a new folder outside', { targetDir: path.join(outside, 'new') }],
    ['a new folder behind a link', { targetDir: path.join(library, 'link', 'new') }],
    ['a name that leads outside', { safeName: path.join('..', 'outside', 'x') }],
    ['the parent folder as name', { safeName: '..' }],
    ['a folder that is not text', { targetDir: [library] }],
  ]) {
    await t.test(`POST /api/usdb/download refuses ${name}`, () =>
      refused('/api/usdb/download', { ...download, ...fields }),
    );
  }

  // the file system answers these with an error, not with "does not exist"
  const unreadable = [
    ['a name too long for the file system', { artist: 'B'.repeat(200), title: 'S'.repeat(200) }],
    ['a folder below a file', { targetDir: path.join(txtPath, 'new') }],
  ];
  for (const [name, fields] of unreadable) {
    await t.test(`${name} is skipped, also at a restart, and the other jobs run`, async () => {
      const bad = { ...download, ...fields };
      await refused('/api/usdb/download', bad);
      const res = await send('POST', '/api/usdb/download', [bad, download]);
      const { jobIds } = await res.json();
      assert.strictEqual(jobIds?.length, 1);
      await finished(queue.getDownloadJob, jobIds[0]);

      const jobId = `d-${name}`;
      const saved = { ...bad, jobId, status: 'pending', videoMode: 'none', progress: 0, log: [] };
      fs.writeFileSync(jobsFile, JSON.stringify({ version: 1, download: [saved], separator: [] }));
      assert.deepStrictEqual(queue.restoreJobQueues(), { download: 1, separator: 0 });
      assert.match(queue.getDownloadJob(jobId).error ?? '', /not in a library folder/);
    });
  }

  await t.test('valid entries of a list are queued, the others skipped', async () => {
    const sep = await send('POST', '/api/separator/job', [
      { ...separation, songDir: outside },
      { songId: song.id, type: 'separate' },
    ]);
    const { jobIds } = await sep.json();
    assert.strictEqual(jobIds.length, 1);
    const job = await finished(queue.getSeparatorJob, jobIds[0]);
    assert.strictEqual(job.songDir, songDir);
    nothingOutside();
  });

  await t.test(
    'downloads into the song folder, a new one and the download folder run',
    async () => {
      const newDir = path.join(library, 'Band - Newer');
      const res = await send('POST', '/api/usdb/download', [
        { ...download, title: 'Song', safeName: 'Band - Song', targetDir: songDir },
        { ...download, title: 'Newer', targetDir: newDir },
        { ...download, targetDir: path.join(downloads, 'Mine') },
        download,
      ]);
      const { jobIds } = await res.json();
      assert.strictEqual(jobIds.length, 4);
      for (const id of jobIds) {
        const job = await finished(queue.getDownloadJob, id);
        assert.strictEqual(job.status, 'done', job.error);
      }
      assert.ok(fs.existsSync(path.join(songDir, 'Band - Song.m4a')));
      assert.ok(fs.existsSync(path.join(newDir, 'Band - Newer.txt')));
      assert.ok(fs.existsSync(path.join(downloads, 'Mine', 'Band - New.txt')));
      assert.ok(fs.existsSync(path.join(downloads, 'Band - New', 'Band - New.txt')));
    },
  );

  await t.test('a download folder that does not exist yet is created', async () => {
    serverConfig.downloadDir = path.join(tmp, 'later', 'downloads');
    const {
      jobIds: [id],
    } = queue.addDownloadJobs(download);
    const job = await finished(queue.getDownloadJob, id);
    serverConfig.downloadDir = downloads;
    assert.strictEqual(job.status, 'done', job.error);
  });

  await t.test('PUT /api/songs/:id/txt refuses lyrics that are not text', async () => {
    const lyrics = fs.readFileSync(txtPath, 'utf-8');
    for (const txtContent of [['a', 'b'], { a: 1 }, 5, true]) {
      const res = await send('PUT', `/api/songs/${song.id}/txt`, { txtContent });
      assert.strictEqual(res.status, 400, JSON.stringify(txtContent));
      assert.strictEqual(fs.readFileSync(txtPath, 'utf-8'), lyrics);
    }
    const res = await send('PUT', `/api/songs/${song.id}/txt`, { txtContent: LYRICS });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(fs.readFileSync(txtPath, 'utf-8'), LYRICS);
  });

  await t.test(
    'restored jobs outside the library end with an error and touch nothing',
    async () => {
      // what an interrupted download would leave: the clean-up must not run outside either
      const partial = path.join(outside, 'Band - Song.m4a.part');
      fs.writeFileSync(partial, 'x');
      const job = { progress: 0, log: [], error: null };
      const saved = { ...job, ...download, videoMode: 'none', safeName: 'Band - Song' };
      const inside = { ...saved, mayEditSongs: true };
      const sep = { ...job, ...separation, type: 'separate', safeName: 'Song' };
      fs.writeFileSync(
        jobsFile,
        JSON.stringify({
          version: 1,
          download: [
            { ...saved, jobId: 'd-pending', status: 'pending', targetDir: outside },
            { ...saved, jobId: 'd-running', status: 'running', targetDir: outside },
            { ...saved, jobId: 'd-looping', status: 'running', restarts: 2, targetDir: outside },
            { ...saved, jobId: 'd-no-right', status: 'pending', targetDir: songDir },
            { ...inside, jobId: 'd-inside', status: 'pending', targetDir: songDir },
            { ...saved, jobId: 'd-done', status: 'done', targetDir: outside },
          ],
          separator: [
            { ...sep, jobId: 's-pending', status: 'pending', songDir: outside },
            { ...sep, jobId: 's-looping', status: 'running', restarts: 2, songDir: outside },
            { ...sep, jobId: 's-downloads', status: 'pending', songDir: downloads },
          ],
        }),
      );
      assert.deepStrictEqual(queue.restoreJobQueues(), { download: 6, separator: 3 });
      for (const id of ['d-pending', 'd-running', 'd-looping']) {
        const ended = await finished(queue.getDownloadJob, id);
        assert.match(ended.error ?? '', /not in a library folder/, id);
      }
      for (const id of ['s-pending', 's-looping']) {
        const ended = await finished(queue.getSeparatorJob, id);
        assert.match(ended.error ?? '', /not in a library folder/, id);
      }
      // saved by a server from before #2227: the song that is there stays
      const noRight = await finished(queue.getDownloadJob, 'd-no-right');
      assert.match(noRight.error ?? '', /Permission denied/);
      const done = await finished(queue.getDownloadJob, 'd-inside');
      assert.strictEqual(done.status, 'done', done.error);
      assert.strictEqual(queue.getDownloadJob('d-done').status, 'done');
      // the automatic separation of a song in the download folder still starts
      const own = await finished(queue.getSeparatorJob, 's-downloads');
      assert.doesNotMatch(own.error, /not in a library folder/);
      assert.ok(fs.existsSync(partial));
      fs.rmSync(partial);
      nothingOutside();
    },
  );
});
