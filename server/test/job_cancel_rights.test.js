const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// A download or separation of something with "hang" in its name runs until it is cancelled
const HANG = 'while :; do sleep 0.05; done';
const STUBS = {
  'yt-dlp': [
    'out=""; prev=""',
    'for a in "$@"; do [ "$prev" = "-o" ] && out="$a"; prev="$a"; done',
    'case "$*" in *--extract-audio*) ;; *) exit 0 ;; esac',
    `case "$out" in *hang*download*) ${HANG} ;; *) echo audio > "$out" ;; esac`,
  ],
  'audio-separator': [HANG],
  // without these a separation ends at once where whisper_timestamped is missing, and the
  // installation behind it would run the real pip3
  python3: ['exit 0'],
  pip3: ['exit 1'],
};

test('A key cancels only its own jobs without management rights (#2236)', async (t) => {
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const queue = require('../dist/plugins/melodiq/services/queueManager.js');
  const { addOrUpdateSongInCache } = require('../dist/plugins/melodiq/services/scanner.js');

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-cancel-rights-'));
  const [bin, library] = ['bin', 'library'].map((d) => path.join(tmp, d));
  for (const dir of [bin, library]) fs.mkdirSync(dir);
  for (const [name, lines] of Object.entries(STUBS)) {
    const script = ['#!/bin/sh', '[ "$1" = "--version" ] && exit 0', ...lines, ''];
    fs.writeFileSync(path.join(bin, name), script.join('\n'), { mode: 0o755 });
  }
  const before = {
    PATH: process.env.PATH,
    MODELS_DIR: process.env.MODELS_DIR,
    autoVocalSeparation: serverConfig.autoVocalSeparation,
  };
  process.env.PATH = `${bin}${path.delimiter}${before.PATH}`;
  process.env.MODELS_DIR = path.join(tmp, 'models');
  serverConfig.autoVocalSeparation = true;
  const app = await createGalaxyServer({ port: 0, activePlugins: ['melodiq'] });
  serverConfig.addDirectory(library);
  const guest = serverConfig.createApiKey('Guest', false, false);
  const other = serverConfig.createApiKey('Other', false, true, { allowSongEditing: true });
  const manager = serverConfig.createApiKey('Manager', true, false);
  const owner = { token: serverConfig.token };
  t.after(() => {
    for (const job of queue.getDownloadJobsList()) queue.clearDownloadJobs(job.jobId);
    for (const job of queue.getSeparatorJobsList()) queue.clearSeparatorJobs(job.jobId);
    process.env.PATH = before.PATH;
    if (before.MODELS_DIR === undefined) delete process.env.MODELS_DIR;
    else process.env.MODELS_DIR = before.MODELS_DIR;
    serverConfig.autoVocalSeparation = before.autoVocalSeparation;
    for (const key of [guest, other, manager]) serverConfig.deleteApiKey(key.id);
    serverConfig.removeDirectory(library);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  const send = async (key, method, url, body) => {
    const res = await app.request(url, {
      method,
      headers: { Authorization: `Bearer ${key.token}`, 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: res.status, body: await res.json() };
  };
  const until = async (check, what) => {
    for (const end = Date.now() + 10_000; Date.now() < end;) {
      const value = check();
      if (value) return value;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error(`Timed out: ${what}`);
  };
  const cancel = async (key, url) => (await send(key, 'DELETE', url)).status;
  const refused = async (key, url) => {
    const { status, body } = await send(key, 'DELETE', url);
    assert.strictEqual(status, 403, url);
    assert.match(body.error, /Permission denied/);
  };

  const DOWNLOADS = '/api/usdb/jobs';
  const download = async (key, title, extra = {}) => {
    const request = {
      artist: 'Band',
      title,
      youtubeUrl: 'https://youtu.be/aaaaaaaaaaa',
      targetDir: path.join(library, title),
      safeName: title,
      autoSeparate: false,
      ...extra,
    };
    const { body } = await send(key, 'POST', '/api/usdb/download', request);
    return body.jobIds[0];
  };
  const downloadStatus = (id) => queue.getDownloadJob(id)?.status;
  const running = (id) => until(() => downloadStatus(id) === 'running', `${id} runs`);

  const SEPARATIONS = '/api/separator/jobs';
  const separate = async (key, title) => {
    const dir = path.join(library, `Song ${title}`);
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, 's.mp3'), 'x');
    const lines = [`#TITLE:${title}`, '#ARTIST:Band', '#MP3:s.mp3', '#BPM:300', '#GAP:0'];
    fs.writeFileSync(path.join(dir, 's.txt'), [...lines, ': 0 4 60 la', 'E', ''].join('\n'));
    const { id } = await addOrUpdateSongInCache(path.join(dir, 's.txt'));
    const { body } = await send(key, 'POST', '/api/separator/job', { songId: id });
    return body.jobIds[0];
  };
  const separatorStatus = (id) => queue.getSeparatorJob(id)?.status;

  await t.test('downloads: only those the key queued', async () => {
    const first = await download(owner, 'hang download');
    await running(first);
    const waiting = await download(owner, 'waiting');
    const own = await download(guest, 'own');
    for (const key of [guest, other]) {
      await refused(key, `${DOWNLOADS}/${first}`);
      await refused(key, `${DOWNLOADS}/${waiting}`);
    }
    await refused(other, `${DOWNLOADS}/${own}`);
    assert.deepStrictEqual([first, waiting, own].map(downloadStatus), [
      'running',
      'pending',
      'pending',
    ]);

    assert.strictEqual(await cancel(guest, `${DOWNLOADS}/${own}`), 200);
    assert.strictEqual(downloadStatus(own), undefined);
    assert.strictEqual(await cancel(manager, `${DOWNLOADS}/${waiting}`), 200);
    assert.strictEqual(await cancel(owner, `${DOWNLOADS}/${first}`), 200);
    assert.deepStrictEqual(queue.getDownloadJobsList(), []);
  });

  await t.test('finished jobs: every key takes them off the list', async () => {
    const [one, two] = [await download(owner, 'one'), await download(owner, 'two')];
    await until(() => downloadStatus(two) === 'done', 'downloads end');
    assert.strictEqual(await cancel(guest, `${DOWNLOADS}/${one}`), 200);
    assert.strictEqual(await cancel(guest, `${DOWNLOADS}/${one}`), 200, 'gone already');
    assert.strictEqual(downloadStatus(one), undefined);
    const hanging = await download(owner, 'hang download 2');
    assert.strictEqual(await cancel(guest, DOWNLOADS), 200);
    assert.deepStrictEqual(
      queue.getDownloadJobsList().map((j) => j.jobId),
      [hanging],
      'what runs stays',
    );
    assert.strictEqual(await cancel(owner, `${DOWNLOADS}/${hanging}`), 200);
  });

  await t.test('separations: only those the key queued, never the installation', async () => {
    const first = await separate(owner, 'first');
    await until(() => separatorStatus(first) === 'running', 'the separation runs');
    const own = await separate(guest, 'own');
    const install = queue.addSeparatorInstallJob();
    for (const id of [first, install]) await refused(guest, `${SEPARATIONS}/${id}`);
    await refused(other, `${SEPARATIONS}/${own}`);
    assert.deepStrictEqual([first, own, install].map(separatorStatus), [
      'running',
      'pending',
      'pending',
    ]);

    assert.strictEqual(await cancel(guest, `${SEPARATIONS}/${own}`), 200);
    assert.strictEqual(await cancel(manager, `${SEPARATIONS}/${install}`), 200);
    assert.strictEqual(await cancel(owner, `${SEPARATIONS}/${first}`), 200);
    assert.deepStrictEqual(queue.getSeparatorJobsList(), []);
  });

  await t.test('the separation after a download belongs to the key of the download', async () => {
    const id = await download(guest, 'with stems', { autoSeparate: true });
    await until(() => downloadStatus(id) === 'done', 'the download ends');
    const [{ jobId }] = queue.getSeparatorJobsList();
    await refused(other, `${SEPARATIONS}/${jobId}`);
    assert.strictEqual(await cancel(guest, `${SEPARATIONS}/${jobId}`), 200);
    assert.strictEqual(separatorStatus(jobId), undefined);
  });

  await t.test('after a restart the owner of a job is known, none for an older job', async () => {
    const hanging = await download(owner, 'hang download 3');
    await running(hanging);
    const own = await download(guest, 'saved');
    const file = path.join(path.dirname(process.env.CONFIG_PATH), 'melodiq-jobs.json');
    const saved = JSON.parse(fs.readFileSync(file, 'utf-8'));
    const job = saved.download.find((j) => j.jobId === own);
    const { requestedBy, ...old } = job;
    assert.strictEqual(requestedBy, guest.id);
    queue.clearDownloadJobs(own);
    fs.writeFileSync(file, JSON.stringify({ ...saved, download: [job, { ...old, jobId: 'old' }] }));
    assert.strictEqual(queue.restoreJobQueues().download, 2);

    await refused(guest, `${DOWNLOADS}/old`);
    await refused(other, `${DOWNLOADS}/${own}`);
    assert.strictEqual(await cancel(guest, `${DOWNLOADS}/${own}`), 200);
    assert.strictEqual(await cancel(manager, `${DOWNLOADS}/old`), 200);
    assert.strictEqual(await cancel(owner, `${DOWNLOADS}/${hanging}`), 200);
  });
});
