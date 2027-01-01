const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');

const { pairHosts, freePort: freeLinkPort } = require('../test-support/paired-hosts.cjs');

const { installFakeSeparator } = require('../test-support/fake-separator.cjs');

const freePort = () =>
  new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const waitFor = async (check, what, timeoutMs = 20000) => {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const value = await check();
    if (value) return value;
    await pause(50);
  }
  throw new Error(`Timed out waiting for ${what}`);
};

const txtFor = (title) =>
  `#TITLE:${title}\n#ARTIST:Band\n#MP3:${title}.mp3\n#BPM:120\n: 0 4 60 La\nE\n`;

// B, which separates, is a second process with fake ML tools; A, with the queue, is this one.
test('automatic separation on another server', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'share-auto-'));
  const dirs = Object.fromEntries(
    ['aSongs', 'aState', 'bSongs', 'bNotes', 'bConfig'].map((name) => {
      fs.mkdirSync(path.join(tmp, name));
      return [name, path.join(tmp, name)];
    }),
  );
  fs.writeFileSync(path.join(dirs.bConfig, 'config.json'), '{}');
  const fake = installFakeSeparator(path.join(tmp, 'bin'));
  const folderOf = (title) => path.join(dirs.aSongs, `Band - ${title}`);
  const writeSong = (title) => {
    fs.mkdirSync(folderOf(title));
    fs.writeFileSync(path.join(folderOf(title), `${title}.txt`), txtFor(title));
    fs.writeFileSync(path.join(folderOf(title), `${title}.mp3`), crypto.randomBytes(100_000));
  };
  writeSong('One');
  writeSong('Broken');

  const port = await freePort();
  const linkPort = await freeLinkPort();
  const B = `http://127.0.0.1:${port}`;
  const bMaster = { Authorization: 'Bearer b-master-token', 'Content-Type': 'application/json' };
  let child = null;
  const startB = async () => {
    child = spawn(process.execPath, [path.join(__dirname, '..', 'dist', 'index.js')], {
      env: {
        PATH: fake.path,
        CONFIG_PATH: path.join(dirs.bConfig, 'config.json'),
        TOKEN: 'b-master-token',
        PORT: String(port),
        HOST_LINK_PORT: String(linkPort),
        MUSIC_DIR: dirs.bSongs,
        NOTES_DIR: dirs.bNotes,
        DRAWPOT_DIR: path.join(dirs.bConfig, 'drawpots'),
        MODELS_DIR: path.join(tmp, 'models'),
        PLUGINS: 'melodiq',
        NO_BROWSER: 'true',
      },
      stdio: 'ignore',
    });
    await waitFor(
      async () => (await fetch(`${B}/health`).catch(() => null))?.ok === true,
      'server B to start',
    );
  };
  const stopB = async () => {
    if (!child) return;
    const ended = once(child, 'exit');
    if (child.kill()) await ended;
    child = null;
  };
  const owner = async (url, method = 'GET', body) => {
    const res = await fetch(`${B}${url}`, {
      method,
      headers: bMaster,
      body: body && JSON.stringify(body),
    });
    return res.json();
  };
  /** Every separation B ran or runs, by song title. */
  const bJobs = async (title) =>
    (await owner('/api/separator/jobs')).filter((job) => job.title === title);
  await startB();

  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const scanner = require('../dist/plugins/melodiq/services/scanner.js');
  const { HostStore } = require('../dist/plugins/share/hosts.js');
  const { PullManager } = require('../dist/plugins/share/pullManager.js');
  const { openPairedShare } = require('../dist/plugins/share/pairedShare.js');
  const { createRequest, cancelRequest } = require('../dist/plugins/share/process/client.js');
  const { separableSong, songUpload } = require('../dist/plugins/share/process/localSong.js');
  const { ProcessRunner } = require('../dist/plugins/share/process/runner.js');
  const { TaskStore } = require('../dist/plugins/share/process/tasks.js');
  const { AutoSeparation } = require('../dist/plugins/share/auto/service.js');
  const { AutoStore } = require('../dist/plugins/share/auto/store.js');
  serverConfig.directories.push(dirs.aSongs);

  const hosts = new HostStore(() => dirs.aState);
  const tasks = new TaskStore(() => dirs.aState);
  const store = new AutoStore(() => dirs.aState);
  let clockAhead = 0;
  const started = [];
  const create = () => {
    const runner = new ProcessRunner({ hosts, tasks, pollMs: 50, retryMs: 100 });
    const auto = new AutoSeparation({
      runner,
      store,
      pollMs: 50,
      retryMs: 200,
      watchMs: 50,
      now: () => Date.now() + clockAhead,
    });
    started.push({ runner, auto });
    return { runner, auto };
  };
  let { runner, auto } = create();
  const manager = new PullManager(hosts);
  const app = await createGalaxyServer({
    port: 3000,
    activePlugins: ['melodiq'],
    pullManager: manager,
    processRunner: runner,
    autoSeparation: auto,
  });
  await scanner.initialScan();
  t.after(async () => {
    for (const s of started) {
      s.auto.stop();
      s.runner.stop();
    }
    await stopB();
    serverConfig.directories.splice(serverConfig.directories.indexOf(dirs.aSongs), 1);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  const a = (url, { method = 'GET', body } = {}) =>
    app.request(`/api/share/pull/auto${url}`, {
      method,
      headers: {
        Authorization: `Bearer ${serverConfig.token}`,
        'Content-Type': 'application/json',
      },
      body: body && JSON.stringify(body),
    });
  const songOf = (title) => scanner.getSongCache().find((s) => s.title === title);
  /** A song that arrives in the library, and with the setting on in the queue. */
  const addSong = async (title) => {
    writeSong(title);
    await scanner.refreshSongFolder(folderOf(title));
    if (store.read().enabled) await waitFor(() => itemOf(title), `${title} queued`);
  };
  const itemOf = (title) => auto.view().items.find((i) => i.title === title);
  const separated = (title) =>
    waitFor(() => songOf(title).hasSeparation && !itemOf(title), `${title} separated`);
  const blocked = (reason) => waitFor(() => auto.view().blocked === reason, `blocked: ${reason}`);

  const grant = await pairHosts({ manager, stateDir: dirs.aState, owner, port });
  const allow = (process) => owner(`/api/share/grants/${grant.id}`, 'PUT', { process });

  await t.test('off: a download is not queued', async () => {
    await scanner.refreshSongFolder(folderOf('One'));
    await pause(100);
    assert.deepStrictEqual(auto.view().items, []);
    assert.strictEqual((await (await a('/backlog')).json()).count, 2);
  });

  await t.test('no permission yet: the songs wait and lose no try', async () => {
    const res = await a('', { method: 'PUT', body: { enabled: true } });
    assert.strictEqual((await res.json()).waiting, 2);
    await blocked('not_allowed');
    assert.strictEqual(auto.view().waiting, 2);
    assert.ok(store.read().items.every((i) => i.attempts === 0 && !i.sent));
    assert.deepStrictEqual(tasks.list(), []);
  });

  await t.test('one bad song is given up with its reason and does not block', async () => {
    await allow(true);
    await separated('One');
    await waitFor(() => {
      clockAhead += 5 * 60_000;
      return itemOf('Broken')?.state === 'failed';
    }, 'Broken given up');
    assert.match(itemOf('Broken').error, /exit code 1/);
    assert.strictEqual(store.read().items[0].attempts, 3);
  });

  await t.test('B away, then back', async () => {
    await stopB();
    await addSong('Two');
    await blocked('unreachable');
    assert.strictEqual(itemOf('Two').state, 'waiting');
    await startB();
    await separated('Two');
  });

  await t.test('B full: the song waits and loses no try', async (sub) => {
    const [host] = hosts.list();
    const share = await openPairedShare(hosts, host.id);
    const others = [];
    const makeRoom = async () => {
      const fresh = await openPairedShare(hosts, host.id);
      for (const other of others.splice(0)) await cancelRequest(fresh, other.id);
    };
    // also when an assertion fails: a full B or a song left in the queue stops the later subtests
    sub.after(async () => {
      const left = itemOf('Full');
      if (left) auto.remove(left.songId);
      await auto.configure({ paused: false });
      await makeRoom();
    });
    const sent = sub.mock.method(runner, 'start');
    // the songs that fill B are kept out of the queue
    await auto.configure({ paused: true });
    for (const title of ['F1', 'F2', 'F3']) {
      await addSong(title);
      auto.remove(songOf(title).id);
      const { song, recording } = await separableSong(songOf(title).id);
      others.push(await createRequest(share, (await songUpload(song, recording)).body));
    }
    await addSong('Full');
    await auto.configure({ paused: false });
    await blocked('busy');
    // the third time it is sent, B has refused it twice
    await waitFor(() => sent.mock.callCount() >= 3, 'Full sent again');
    // while B is being asked the song counts as running
    await waitFor(() => itemOf('Full').state === 'waiting', 'Full waiting again');
    assert.strictEqual(store.read().items.find((i) => i.title === 'Full').attempts, 0);
    await makeRoom();
    await separated('Full');
  });

  await t.test('duplicate triggers send a song once', async () => {
    fake.setMode('wait');
    await addSong('Twice');
    const { id } = songOf('Twice');
    for (let i = 0; i < 3; i++) auto.downloaded(id, true);
    auto.prioritize([id, id]);
    await waitFor(() => itemOf('Twice')?.state === 'running', 'Twice running');
    auto.downloaded(id, true);
    await waitFor(async () => (await bJobs('Twice')).length > 0, 'the job on B');
    assert.strictEqual(auto.view().items.filter((i) => i.title === 'Twice').length, 1);
    assert.strictEqual((await bJobs('Twice')).length, 1);
  });

  await t.test('a restart in the middle of a job: followed up, not sent again', async () => {
    await waitFor(() => tasks.list().find((x) => x.title === 'Twice')?.requestId, 'request');
    auto.stop();
    runner.stop();
    ({ runner, auto } = create());
    assert.strictEqual(auto.view().items.find((i) => i.title === 'Twice').state, 'running');
    runner.resume();
    auto.start();
    await pause(300);
    assert.strictEqual((await bJobs('Twice')).length, 1);
    await stopB();
    fake.setMode('ok');
    await startB();
    await separated('Twice');
  });

  await t.test('a song deleted while it waits leaves the queue', async () => {
    await auto.configure({ paused: true });
    await addSong('Gone');
    assert.strictEqual(itemOf('Gone').state, 'waiting');
    const gone = songOf('Gone');
    fs.rmSync(folderOf('Gone'), { recursive: true });
    scanner.removeSongFromCache(gone);
    await auto.configure({ paused: false });
    await waitFor(() => !itemOf('Gone'), 'Gone dropped');
    assert.deepStrictEqual(await bJobs('Gone'), []);
  });

  await t.test('permission removed mid-run: the song waits and loses no try', async () => {
    fake.setMode('wait');
    await addSong('Revoked');
    await waitFor(
      () => tasks.list().find((x) => x.title === 'Revoked')?.state === 'running',
      'run',
    );
    await allow(false);
    await blocked('not_allowed');
    await pause(300);
    assert.strictEqual(itemOf('Revoked').state, 'waiting');
    assert.strictEqual(store.read().items.find((i) => i.title === 'Revoked').attempts, 0);
    fake.setMode('ok');
    await allow(true);
    await separated('Revoked');
  });

  await t.test('remove and try again', async () => {
    await auto.configure({ paused: true });
    await addSong('Kept');
    const res = await a(`/items/${songOf('Kept').id}`, { method: 'DELETE' });
    assert.ok(!(await res.json()).items.some((i) => i.title === 'Kept'));
    const again = await a(`/items/${songOf('Broken').id}/retry`, { method: 'POST' });
    assert.strictEqual(
      (await again.json()).items.find((i) => i.title === 'Broken').state,
      'waiting',
    );
    await auto.configure({ paused: false });
    await waitFor(() => {
      clockAhead += 5 * 60_000;
      return itemOf('Broken')?.state === 'failed';
    }, 'Broken given up again');
  });

  await t.test('turned off mid-run: nothing more is sent, what is separated stays', async () => {
    fake.setMode('wait');
    await addSong('Last');
    await addSong('Never');
    await waitFor(() => tasks.list().find((x) => x.title === 'Last')?.state === 'running', 'run');
    const view = await auto.configure({ enabled: false });
    assert.strictEqual(view.enabled, false);
    assert.deepStrictEqual(
      view.items.map((i) => [i.title, i.state]),
      [['Broken', 'failed']],
    );
    await pause(300);
    assert.deepStrictEqual(await bJobs('Never'), []);
    assert.strictEqual(songOf('One').hasSeparation, true);
  });
});
