// yt-dlp gets only YouTube videos from requests and saved jobs (#2192), and never as an option (#1434).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const VIDEO = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';

test('only the address of a YouTube video reaches yt-dlp (#1434, #2192)', async (t) => {
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const queue = require('../dist/plugins/melodiq/services/queueManager.js');

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-url-'));
  const calls = path.join(tmp, 'calls');
  // one line per call; the search answers with an address
  const stub = `#!/bin/sh\necho "$*" >> "${calls}"\n[ "$1" = --print ] && echo https://youtu.be/searchedHit\nexit 0\n`;
  fs.writeFileSync(path.join(tmp, 'yt-dlp'), stub, { mode: 0o755 });
  const before = { PATH: process.env.PATH, CONFIG_PATH: process.env.CONFIG_PATH };
  const { downloadDir } = serverConfig;
  const app = await createGalaxyServer({ port: 3000, activePlugins: ['melodiq'] });
  process.env.PATH = `${tmp}${path.delimiter}${before.PATH}`;
  process.env.CONFIG_PATH = path.join(tmp, 'config.json');
  serverConfig.downloadDir = path.join(tmp, 'songs');
  t.after(() => {
    Object.assign(process.env, before);
    serverConfig.downloadDir = downloadDir;
    fs.rmSync(tmp, { recursive: true, force: true });
  });
  const headers = {
    Authorization: `Bearer ${serverConfig.token}`,
    'Content-Type': 'application/json',
  };
  const post = (body) =>
    app.request('/api/usdb/download', { method: 'POST', headers, body: JSON.stringify(body) });
  const song = { artist: 'Band', title: 'Song' };
  const ended = async (jobId) => {
    while (!['done', 'error'].includes(queue.getDownloadJob(jobId).status)) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  };

  for (const youtubeUrl of [
    '--exec=touch x',
    '-U',
    'file:///etc/passwd',
    'http://',
    [VIDEO],
    7,
    // the generic extractor of yt-dlp opens every web address, also in the owner's network
    'http://127.0.0.1:8099/private.wav',
    'http://192.168.0.1/watch?v=dQw4w9WgXcQ',
    'http://127.0.0.1/youtube.com/watch?v=dQw4w9WgXcQ',
    'https://youtube.com@127.0.0.1/watch?v=dQw4w9WgXcQ',
    'https://youtube.com.example.org/watch?v=dQw4w9WgXcQ',
    'https://notyoutube.com/watch?v=dQw4w9WgXcQ',
    'https://vimeo.com/76979871',
    // YouTube's own forwarding page, and pages without a video
    'https://www.youtube.com/redirect?q=http%3A%2F%2F127.0.0.1%3A8099%2Fprivate.wav',
    'https://www.youtube.com/',
    'https://youtu.be/short',
  ]) {
    await t.test(`POST /api/usdb/download refuses ${JSON.stringify(youtubeUrl)}`, async () => {
      const res = await post({ ...song, youtubeUrl });
      assert.strictEqual(res.status, 400);
      assert.match((await res.json()).error, /YouTube video/);
    });
  }

  await t.test('no job is queued for a refused address, and the answer names it', async () => {
    const res = await post([
      { ...song, title: 'Good', youtubeUrl: VIDEO },
      { ...song, title: 'Bad', youtubeUrl: 'http://127.0.0.1:8099/private.wav' },
    ]);
    assert.strictEqual(res.status, 200);
    const { jobIds, refused } = await res.json();
    assert.strictEqual(jobIds.length, 1);
    assert.strictEqual(queue.getDownloadJob(jobIds[0]).title, 'Good');
    assert.strictEqual(refused.length, 1);
    assert.strictEqual(refused[0].title, 'Bad');
    assert.match(refused[0].error, /YouTube video/);
    await ended(jobIds[0]);
  });

  await t.test('a saved job with such an address ends with an error', () => {
    const saved = { ...song, status: 'pending', progress: 0, log: [] };
    const addresses = ['--exec=touch x', 'http://127.0.0.1:8099/private.wav'];
    const download = addresses.map((youtubeUrl, i) => ({ ...saved, jobId: `u${i}`, youtubeUrl }));
    const file = path.join(tmp, 'melodiq-jobs.json');
    fs.writeFileSync(file, JSON.stringify({ version: 1, download, separator: [] }));
    queue.restoreJobQueues();
    for (const { jobId } of download) {
      const job = queue.getDownloadJob(jobId);
      assert.strictEqual(job.status, 'error');
      assert.match(job.error, /YouTube video/);
    }
  });

  await t.test('every address and search stands after --', async () => {
    fs.rmSync(calls, { force: true });
    const search = await app.request('/api/youtube/search?q=--exec%20x', { headers });
    assert.strictEqual(search.status, 200);
    for (const youtubeUrl of ['HTTP://youtu.be/dQw4w9WgXcQ?t=5', null]) {
      const { jobIds } = await (await post({ ...song, youtubeUrl })).json();
      await ended(jobIds[0]);
    }
    const lines = fs.readFileSync(calls, 'utf-8').trim().split('\n');
    const targets = lines.filter((l) => l !== '--version').map((l) => l.split(' -- ')[1]);
    assert.deepStrictEqual(targets, [
      'ytsearch5:--exec x',
      VIDEO, // cover, then audio
      VIDEO,
      'ytsearch1:Band Song',
      'https://www.youtube.com/watch?v=searchedHit',
      'https://www.youtube.com/watch?v=searchedHit',
    ]);
  });

  await t.test('a saved job with a YouTube address runs with the rebuilt one', async () => {
    fs.rmSync(calls, { force: true });
    const job = { ...song, jobId: 'ok', status: 'pending', progress: 0, log: [] };
    const download = [{ ...job, youtubeUrl: 'http://m.youtube.com/watch?v=dQw4w9WgXcQ&list=x' }];
    const file = path.join(tmp, 'melodiq-jobs.json');
    fs.writeFileSync(file, JSON.stringify({ version: 1, download, separator: [] }));
    queue.restoreJobQueues();
    await ended('ok');
    const lines = fs.readFileSync(calls, 'utf-8').trim().split('\n');
    const targets = lines.filter((l) => l !== '--version').map((l) => l.split(' -- ')[1]);
    assert.deepStrictEqual(targets, [VIDEO, VIDEO]);
  });
});

test('every usual form of a YouTube address names its video (#2192)', () => {
  const { youTubeVideoUrl } = require('../dist/plugins/melodiq/services/videoUrl.js');
  for (const url of [
    VIDEO,
    'https://youtube.com/watch?list=PL1&v=dQw4w9WgXcQ',
    'https://music.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://youtu.be/dQw4w9WgXcQ?si=abc',
    'https://www.youtube.com/shorts/dQw4w9WgXcQ',
    'https://www.youtube.com/live/dQw4w9WgXcQ?feature=share',
    'https://www.youtube.com/embed/dQw4w9WgXcQ',
    'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ',
    'https://www.youtube.com/v/dQw4w9WgXcQ',
  ]) {
    assert.strictEqual(youTubeVideoUrl(url), VIDEO, url);
  }
});
