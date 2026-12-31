const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('Song download into an existing song folder (#486)', async (t) => {
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const { resolveDownloadRequest } = require('../dist/plugins/melodiq/services/downloadRequest.js');
  const { videoHeader } = require('../dist/plugins/melodiq/services/ultrastarTxt.js');

  const library = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-download-'));
  const songDir = path.join(library, 'Band - Song');
  fs.mkdirSync(songDir);
  const txtPath = path.join(songDir, 'Band - Song.txt');
  fs.writeFileSync(txtPath, '#TITLE:Song\n#ARTIST:Band\nE\n');
  const song = { id: 'abc', txtPath, artist: 'Band', title: 'Song' };
  t.after(() => fs.rmSync(library, { recursive: true, force: true }));
  /** Folder and file name a request for this song downloads to; null when it is refused. */
  const targetOf = (indexed, dirs) => {
    const req = resolveDownloadRequest({ songId: indexed.id }, [indexed], dirs);
    return req && { targetDir: req.targetDir, safeName: req.safeName };
  };

  await t.test('a song downloads into the folder and under the name of its .txt', () => {
    assert.deepStrictEqual(targetOf(song, [library]), {
      targetDir: songDir,
      safeName: 'Band - Song',
    });
  });

  await t.test('a song without .txt (#568) downloads into its folder, named after it', () => {
    const scoreOnly = path.join(library, 'Composer - Etude');
    fs.mkdirSync(scoreOnly);
    assert.deepStrictEqual(targetOf({ ...song, txtPath: '', folder: scoreOnly }, [library]), {
      targetDir: scoreOnly,
      safeName: 'Composer - Etude',
    });
  });

  await t.test('a song outside the library directories is refused', () => {
    assert.strictEqual(targetOf(song, [path.join(os.tmpdir(), 'elsewhere')]), null);
  });

  await t.test('a request with songId downloads into that folder, under its own name', () => {
    const req = resolveDownloadRequest(
      {
        songId: 'abc',
        artist: 'Other',
        title: 'Other',
        youtubeUrl: 'https://youtu.be/xxxxxxxxxxx',
        targetDir: '/x',
      },
      [song],
      [library],
    );
    assert.strictEqual(req.targetDir, songDir);
    assert.strictEqual(req.safeName, 'Band - Song');
    assert.strictEqual(req.artist, 'Band');
    assert.strictEqual(req.title, 'Song');
    assert.strictEqual(req.youtubeUrl, 'https://youtu.be/xxxxxxxxxxx');
  });

  await t.test('an unknown songId is rejected, a request without one is unchanged', () => {
    assert.strictEqual(
      resolveDownloadRequest({ songId: 'nope', artist: 'a', title: 'b' }, [song], [library]),
      null,
    );
    const plain = { artist: 'a', title: 'b' };
    assert.strictEqual(resolveDownloadRequest(plain, [song], [library]), plain);
  });

  await t.test('videoHeader reads the #VIDEO value', () => {
    assert.strictEqual(videoHeader('#TITLE:x\n#VIDEO:clip.mp4\nE'), 'clip.mp4');
    assert.strictEqual(videoHeader('#TITLE:x\nE'), '');
    assert.strictEqual(videoHeader(null), '');
  });

  await t.test('POST /api/usdb/download with an unknown songId queues nothing', async () => {
    const app = await createGalaxyServer({ port: 3000, activePlugins: ['melodiq'] });
    const res = await app.request('/api/usdb/download', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${serverConfig.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ songId: 'does-not-exist', artist: 'a', title: 'b' }),
    });
    assert.strictEqual(res.status, 400);
  });
});

test('Auto vocal separation skips downloads that opt out (#941)', async (t) => {
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const { SEPARATOR_JOBS } = require('../dist/plugins/melodiq/services/jobStore.js');

  // a yt-dlp stub first in PATH: every call succeeds, so no real download runs
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-autosep-'));
  const bin = path.join(tmp, 'bin');
  const library = path.join(tmp, 'library');
  fs.mkdirSync(bin);
  fs.mkdirSync(library);
  fs.copyFileSync(path.join(__dirname, '../test-support/yt-dlp.sh'), path.join(bin, 'yt-dlp'));
  // not installed: a queued separator job fails on its own
  fs.writeFileSync(path.join(bin, 'audio-separator'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
  const before = {
    PATH: process.env.PATH,
    autoVocalSeparation: serverConfig.autoVocalSeparation,
    downloadDir: serverConfig.downloadDir,
  };
  process.env.PATH = `${bin}${path.delimiter}${process.env.PATH}`;
  serverConfig.autoVocalSeparation = true;
  serverConfig.downloadDir = library;
  t.after(() => {
    process.env.PATH = before.PATH;
    serverConfig.autoVocalSeparation = before.autoVocalSeparation;
    serverConfig.downloadDir = before.downloadDir;
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  const app = await createGalaxyServer({ port: 3000, activePlugins: ['melodiq'] });
  const headers = {
    Authorization: `Bearer ${serverConfig.token}`,
    'Content-Type': 'application/json',
  };
  /** Runs one download through POST /api/usdb/download; resolves to its finished status. */
  const download = async (req) => {
    const res = await app.request('/api/usdb/download', {
      method: 'POST',
      headers,
      body: JSON.stringify([
        { youtubeUrl: 'https://youtu.be/xxxxxxxxxxx', videoMode: 'none', ...req },
      ]),
    });
    const { jobIds } = await res.json();
    for (;;) {
      const status = await (await app.request(`/api/usdb/status/${jobIds[0]}`, { headers })).json();
      if (status.status === 'done' || status.status === 'error') return status;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  };
  const queuedFor = (folder) =>
    [...SEPARATOR_JOBS.values()].filter(
      (j) => j.type === 'separate' && j.songDir === path.join(library, folder),
    );

  await t.test(
    'a Melodiq Notes download (autoSeparate false) queues no separator job',
    async () => {
      const status = await download({ artist: 'Notes', title: 'Song', autoSeparate: false });
      assert.strictEqual(status.status, 'done', status.error);
      assert.strictEqual(queuedFor('Notes - Song').length, 0);
      assert.match(status.log.join('\n'), /Auto Vocal Separation skipped/);
    },
  );

  await t.test('a Melodiq download (no flag) still queues one', async () => {
    const status = await download({ artist: 'Melodiq', title: 'Song' });
    assert.strictEqual(status.status, 'done', status.error);
    assert.strictEqual(queuedFor('Melodiq - Song').length, 1);
    assert.strictEqual(queuedFor('Melodiq - Song')[0].audioFile, 'Melodiq - Song.m4a');
  });
});
