const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const TXT = '#TITLE:Song\n#ARTIST:Band\n#MP3:s.mp3\n#BPM:300\n#GAP:0\n: 0 4 60 la\nE\n';

// The PATH holds only the stubs a test writes. A program that cannot be started must fail its job;
// an unhandled `error` event would end the server (here: fail this file).
test('A missing program fails the job, not the server (#1305)', async (t) => {
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const { addOrUpdateSongInCache } = require('../dist/plugins/melodiq/services/scanner.js');

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-missing-'));
  const bin = path.join(tmp, 'bin');
  const songDir = path.join(tmp, 'library', 'Band - Song');
  fs.mkdirSync(bin);
  fs.mkdirSync(songDir, { recursive: true });
  for (const f of ['s.mp3', 's (Vocals).mp3']) fs.writeFileSync(path.join(songDir, f), 'x');
  const txtPath = path.join(songDir, 's.txt');
  fs.writeFileSync(txtPath, TXT);

  const env = { PATH: process.env.PATH, HOME: process.env.HOME };
  const app = await createGalaxyServer({ port: 3000, activePlugins: ['melodiq'] });
  serverConfig.addDirectory(path.join(tmp, 'library'));
  process.env.PATH = bin;
  process.env.HOME = tmp;
  t.after(() => {
    Object.assign(process.env, env);
    serverConfig.removeDirectory(path.join(tmp, 'library'));
    fs.rmSync(tmp, { recursive: true, force: true });
  });
  const { id: songId } = await addOrUpdateSongInCache(txtPath);

  const stub = (name, ...lines) =>
    fs.writeFileSync(path.join(bin, name), ['#!/bin/sh', ...lines, ''].join('\n'), { mode: 0o755 });
  const send = async (method, url, body) => {
    const res = await app.request(url, {
      method,
      headers: {
        Authorization: `Bearer ${serverConfig.token}`,
        'Content-Type': 'application/json',
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    assert.strictEqual(res.status, 200, `${method} ${url}`);
    return res.json();
  };
  const finished = async (jobId) => {
    for (const end = Date.now() + 10_000; Date.now() < end;) {
      const job = await send('GET', `/api/separator/status/${jobId}`);
      if (job.status === 'done' || job.status === 'error') return job;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error('Timed out: the job never ended');
  };
  const startSync = async () =>
    (await send('POST', '/api/separator/job', { songId, type: 'full-sync' })).jobIds[0];

  await t.test('AI sync without python3 says what is missing', async () => {
    const job = await finished(await startSync());
    assert.strictEqual(job.status, 'error');
    assert.match(job.error, /^python3 was not found.*AI sync needs Python 3/);
    assert.strictEqual((await app.request('/health')).status, 200);
  });

  await t.test('the installation without pip3 says what is missing', async () => {
    const { jobId } = await send('POST', '/api/separator/install');
    const job = await finished(jobId);
    assert.strictEqual(job.status, 'error');
    assert.match(job.error, /^pip3 was not found/);
    assert.strictEqual((await app.request('/health')).status, 200);
  });

  await t.test('the installation includes auditok, which cuts a long intro (#1344)', async () => {
    const calls = path.join(tmp, 'pip-calls');
    stub('pip3', `echo "$@" >> "${calls}"`);
    const { jobId } = await send('POST', '/api/separator/install');
    const job = await finished(jobId);
    fs.rmSync(path.join(bin, 'pip3'));
    assert.strictEqual(job.status, 'done', job.log.join('\n'));
    assert.match(fs.readFileSync(calls, 'utf-8'), /^install .*whisper-timestamped auditok/m);
  });

  await t.test('AI sync without whisper-timestamped fails before the alignment', async () => {
    stub(
      'python3',
      '[ "$1" = "-c" ] || exit 0',
      `echo "ModuleNotFoundError: No module named 'whisper_timestamped'" >&2`,
      'exit 1',
    );
    const job = await finished(await startSync());
    assert.strictEqual(job.status, 'error');
    assert.match(job.error, /whisper-timestamped.*No module named/);
  });

  await t.test('the next job in the queue runs', async () => {
    const { jobId } = await send('POST', '/api/separator/install'); // no pip3: fails
    const syncId = await startSync();
    stub('python3', 'exit 0');
    assert.strictEqual((await finished(jobId)).status, 'error');
    const job = await finished(syncId);
    assert.strictEqual(job.status, 'done', job.log.join('\n'));
  });

  await t.test('without pip3 a yt-dlp release without checksums is tried only once', async (t) => {
    const { ensureYtDlp } = require('../dist/plugins/melodiq/services/ytdlp.js');
    const calls = path.join(tmp, 'calls');
    stub('curl', `echo "$2" >> "${calls}"`, 'exit 1');
    const known = ['/usr/local/bin/yt-dlp', path.join(process.cwd(), 'yt-dlp')];
    if (known.some((p) => fs.existsSync(p))) return t.skip('yt-dlp is installed here');
    const job = { log: [], mayInstallTools: true };
    await assert.rejects(ensureYtDlp(job), /yt-dlp installation failed/);
    await new Promise((resolve) => setTimeout(resolve, 300)); // a second run would still go on
    assert.strictEqual(fs.readFileSync(calls, 'utf-8').trim().split('\n').length, 1);
    assert.strictEqual(job.log.filter((l) => l.startsWith('Downloading ')).length, 0);
  });

  await t.test('a key without management rights installs nothing (#1736)', async (t) => {
    const calls = path.join(tmp, 'guest-calls');
    for (const name of ['pip3', 'curl', 'wget']) stub(name, `echo ${name} >> "${calls}"`, 'exit 1');
    const guest = serverConfig.createApiKey('guest', false, false);
    t.after(() => serverConfig.deleteApiKey(guest.id));
    const ask = (method, url, body) =>
      app.request(url, {
        method,
        headers: { Authorization: `Bearer ${guest.token}`, 'Content-Type': 'application/json' },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
    assert.strictEqual((await ask('POST', '/api/separator/install')).status, 403);

    // a separator job cannot be turned into an installation; without stems the key may start one (#2232)
    fs.rmSync(path.join(songDir, 's (Vocals).mp3'));
    await addOrUpdateSongInCache(txtPath);
    stub('python3', 'exit 0');
    const res = await ask('POST', '/api/separator/job', { songId, type: 'install' });
    const [jobId] = (await res.json()).jobIds;
    await finished(jobId);
    const { SEPARATOR_JOBS } = require('../dist/plugins/melodiq/services/jobStore.js');
    assert.strictEqual(SEPARATOR_JOBS.get(jobId).type, 'separate');

    const known = ['/tmp/yt-dlp', '/usr/local/bin/yt-dlp', path.join(process.cwd(), 'yt-dlp')];
    if (!known.some((p) => fs.existsSync(p))) {
      const search = await ask('GET', '/api/youtube/search?q=x');
      assert.strictEqual(search.status, 503);
      assert.match((await search.json()).error, /yt-dlp is not installed/);
      const song = { artist: 'A', title: 'B' };
      assert.strictEqual((await ask('POST', '/api/usdb/download', song)).status, 503);
    }
    assert.ok(!fs.existsSync(calls), 'neither pip3 nor a download was started');
  });
});
