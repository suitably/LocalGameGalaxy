// #1434: yt-dlp gets only http(s) addresses from requests and saved jobs, and never as an option.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('a video address cannot be an option of yt-dlp (#1434)', async (t) => {
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const queue = require('../dist/plugins/melodiq/services/queueManager.js');

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-url-'));
  const calls = path.join(tmp, 'calls');
  // one line per call; the search answers with an address
  const stub = `#!/bin/sh\necho "$*" >> "${calls}"\n[ "$1" = --print ] && echo https://youtu.be/hit\nexit 0\n`;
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

  for (const youtubeUrl of [
    '--exec=touch x',
    '-U',
    ' https://youtu.be/x',
    'file:///etc/passwd',
    'http://',
    ['https://youtu.be/x'],
    7,
  ]) {
    await t.test(`POST /api/usdb/download refuses ${JSON.stringify(youtubeUrl)}`, async () => {
      assert.strictEqual((await post({ ...song, youtubeUrl })).status, 400);
    });
  }

  await t.test('a saved job with such an address ends with an error', () => {
    const saved = { ...song, jobId: 'u1', status: 'pending', progress: 0, log: [] };
    const download = [{ ...saved, youtubeUrl: '--exec=touch x' }];
    const file = path.join(tmp, 'melodiq-jobs.json');
    fs.writeFileSync(file, JSON.stringify({ version: 1, download, separator: [] }));
    queue.restoreJobQueues();
    const job = queue.getDownloadJob('u1');
    assert.strictEqual(job.status, 'error');
    assert.match(job.error, /not an http\(s\) URL/);
  });

  await t.test('every address and search stands after --', async () => {
    fs.rmSync(calls, { force: true });
    const search = await app.request('/api/youtube/search?q=--exec%20x', { headers });
    assert.strictEqual(search.status, 200);
    for (const youtubeUrl of ['HTTPS://youtu.be/x', null]) {
      const { jobIds } = await (await post({ ...song, youtubeUrl })).json();
      while (!['done', 'error'].includes(queue.getDownloadJob(jobIds[0]).status)) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
    }
    const lines = fs.readFileSync(calls, 'utf-8').trim().split('\n');
    const targets = lines.filter((l) => l !== '--version').map((l) => l.split(' -- ')[1]);
    assert.deepStrictEqual(targets, [
      'ytsearch5:--exec x',
      'HTTPS://youtu.be/x', // cover, then audio
      'HTTPS://youtu.be/x',
      'ytsearch1:Band Song',
      'https://youtu.be/hit',
      'https://youtu.be/hit',
    ]);
  });
});
