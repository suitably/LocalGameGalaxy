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

const waitFor = async (check, what, timeoutMs = 20000) => {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const value = await check();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`Timed out waiting for ${what}`);
};

const txtFor = (title) =>
  `#TITLE:${title}\n#ARTIST:Band\n#MP3:${title}.mp3\n#BPM:120\n: 0 4 60 La\nE\n`;

// B, the processing server, is a second process with fake ML tools; A, which asks, is this one.
test('separation asked from another server over localhost', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'share-process-pull-'));
  const dirs = Object.fromEntries(
    ['aSongs', 'aState', 'bSongs', 'bNotes', 'bConfig'].map((name) => {
      fs.mkdirSync(path.join(tmp, name));
      return [name, path.join(tmp, name)];
    }),
  );
  fs.writeFileSync(path.join(dirs.bConfig, 'config.json'), '{}');
  const fake = installFakeSeparator(path.join(tmp, 'bin'));
  const addSong = (title) => {
    const folder = path.join(dirs.aSongs, `Band - ${title}`);
    fs.mkdirSync(folder);
    fs.writeFileSync(path.join(folder, `${title}.txt`), txtFor(title));
    fs.writeFileSync(path.join(folder, `${title}.mp3`), crypto.randomBytes(200_000));
    return folder;
  };
  const folders = Object.fromEntries(['One', 'Two', 'Three'].map((n) => [n, addSong(n)]));
  const contents = (folder) =>
    Object.fromEntries(
      fs
        .readdirSync(folder)
        .filter((name) => !name.startsWith('.'))
        .map((name) => [name, fs.readFileSync(path.join(folder, name)).toString('base64')]),
    );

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
  await startB();

  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const scanner = require('../dist/plugins/melodiq/services/scanner.js');
  const { HostStore } = require('../dist/plugins/share/hosts.js');
  const { PullManager } = require('../dist/plugins/share/pullManager.js');
  const { ProcessRunner } = require('../dist/plugins/share/process/runner.js');
  const { TaskStore } = require('../dist/plugins/share/process/tasks.js');
  serverConfig.directories.push(dirs.aSongs);

  const hosts = new HostStore(() => dirs.aState);
  const tasks = new TaskStore(() => dirs.aState);
  const newRunner = () => new ProcessRunner({ hosts, tasks, pollMs: 50, retryMs: 100 });
  const runner = newRunner();
  const manager = new PullManager(hosts);
  const app = await createGalaxyServer({
    port: 3000,
    activePlugins: ['melodiq'],
    pullManager: manager,
    processRunner: runner,
  });
  await scanner.initialScan();
  const runners = [runner];
  t.after(async () => {
    for (const r of runners) r.stop();
    await stopB();
    serverConfig.directories.splice(serverConfig.directories.indexOf(dirs.aSongs), 1);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  const a = (url, { method = 'GET', body } = {}) =>
    app.request(`/api/share/pull/process${url}`, {
      method,
      headers: {
        Authorization: `Bearer ${serverConfig.token}`,
        'Content-Type': 'application/json',
      },
      body: body && JSON.stringify(body),
    });
  const songOf = (title) => scanner.getSongCache().find((s) => s.title === title);
  const taskOf = (title) => tasks.list().find((task) => task.title === title);
  const reaches = (title, check, what) =>
    waitFor(() => {
      const task = runners
        .at(-1)
        .list()
        .find((x) => x.title === title);
      return task && check(task) ? task : null;
    }, what);
  const ended = (title, state) => reaches(title, (x) => x.state === state, `${title}: ${state}`);
  let hostId;
  const ask = async (title) => {
    const res = await a('', { method: 'POST', body: { songId: songOf(title).id, hostId } });
    assert.strictEqual(res.status, 200, await res.clone().text());
  };

  await t.test('the owner of the other server has to allow it', async () => {
    await pairHosts({ manager, stateDir: dirs.aState, owner, port });
    hostId = hosts.list()[0].id;
    let { hosts: found } = await (await a('/hosts')).json();
    assert.deepStrictEqual(
      found.map((h) => [h.available, h.reason]),
      [[false, 'not_allowed']],
    );
    await ask('One');
    const failed = await ended('One', 'failed');
    assert.match(failed.error, /may not ask/);

    const [grant] = (await owner('/api/share/grants')).grants;
    await owner(`/api/share/grants/${grant.id}`, 'PUT', { process: true });
    ({ hosts: found } = await (await a('/hosts')).json());
    assert.deepStrictEqual(
      found.map((h) => [h.available, h.reason]),
      [[true, null]],
    );
  });

  await t.test('the stems come back into the song', async () => {
    fake.setMode('ok');
    const audio = fs.readFileSync(path.join(folders.One, 'One.mp3'));
    await ask('One');
    await ended('One', 'done');
    assert.ok(fs.readFileSync(path.join(folders.One, 'One.mp3')).equals(audio));
    const txt = fs.readFileSync(path.join(folders.One, 'One.txt'), 'utf-8');
    for (const line of [
      '#VOCALS:One_(Vocals)_fake.mp3',
      '#INSTRUMENTAL:One_(Instrumental)_fake.mp3',
      '#MP3:One_(Instrumental)_fake.mp3',
      '#ORIGINAL:One.mp3',
      ': 0 4 60 La',
    ]) {
      assert.ok(txt.includes(line), line);
    }
    assert.strictEqual(songOf('One').hasSeparation, true);
    // the other server keeps the song in its library
    assert.ok(fs.existsSync(path.join(dirs.bSongs, 'Band - One', 'One.txt')));
    const again = await a('', { method: 'POST', body: { songId: songOf('One').id, hostId } });
    assert.match((await again.json()).error, /already has separated vocals/);
  });

  await t.test('the songs that can be sent: with a recording and without stems', async () => {
    const res = await a('/songs');
    assert.strictEqual(res.status, 200);
    assert.deepStrictEqual(
      (await res.json()).songIds.sort(),
      [songOf('Two').id, songOf('Three').id].sort(),
    );
    const anonymous = await app.request('/api/share/pull/process/songs');
    assert.strictEqual(anonymous.status, 401);
  });

  await t.test('a failed job leaves the song as it was', async () => {
    fake.setMode('fail');
    const before = contents(folders.Two);
    await ask('Two');
    const failed = await ended('Two', 'failed');
    assert.match(failed.error, /exit code 1/);
    assert.deepStrictEqual(contents(folders.Two), before);
  });

  await t.test('a lost connection and a restart: asked again, then finished', async () => {
    fake.setMode('wait');
    const before = contents(folders.Three);
    await ask('Three');
    await ended('Three', 'running');
    await stopB();
    const lost = await reaches('Three', (x) => x.unreachable, 'unreachable');
    assert.strictEqual(lost.state, 'running');
    assert.deepStrictEqual(contents(folders.Three), before);
    // A restarts too: the request is in its state file
    runners.at(-1).stop();
    assert.strictEqual(taskOf('Three').state, 'running');
    runners.push(newRunner());
    fake.setMode('ok');
    await startB();
    runners.at(-1).resume();
    await ended('Three', 'done');
    assert.strictEqual(songOf('Three').hasSeparation, true);
  });

  await t.test('cancel ends the job on the other server', async () => {
    addSong('Four');
    await scanner.refreshSongFolder(path.join(dirs.aSongs, 'Band - Four'));
    fake.setMode('wait');
    const current = runners.at(-1);
    await current.start(songOf('Four').id, hostId);
    await ended('Four', 'running');
    current.cancel(songOf('Four').id);
    await ended('Four', 'cancelled');
    const { jobs } = { jobs: await owner('/api/separator/jobs') };
    assert.ok(!jobs.some((job) => job.status === 'running' || job.status === 'pending'));
    assert.strictEqual(songOf('Four').hasSeparation, false);
  });

  /** Lets `change` replace one answer of B, the first for which it returns something. */
  const intercept = (t, change) => {
    const client = require('../dist/core/hostLink/client.js');
    const original = client.linkFetch;
    t.after(() => (client.linkFetch = original));
    client.linkFetch = async (target, route, init = {}) => {
      const res = await original(target, route, init);
      const changed = await change(route, init, res);
      if (changed) client.linkFetch = original;
      return changed ?? res;
    };
  };

  await t.test('cancelled before the answer came: nothing stays open over there', async (t) => {
    addSong('Five');
    await scanner.refreshSongFolder(path.join(dirs.aSongs, 'Band - Five'));
    const current = runners.at(-1);
    const { id } = songOf('Five');
    let request;
    intercept(t, async (url, init, res) => {
      if (!url.endsWith('/process/requests') || init.method !== 'POST') return null;
      request = (await res.clone().json()).id;
      assert.strictEqual(current.cancel(id).state, 'cancelled');
      return res;
    });
    await current.start(id, hostId);
    const file = path.join(dirs.bConfig, 'share-process.json');
    await waitFor(
      () =>
        request &&
        JSON.parse(fs.readFileSync(file, 'utf-8')).requests.find((r) => r.id === request).cancelled,
      'the request to end on B',
    );
    assert.strictEqual(taskOf('Five').state, 'cancelled');
  });

  await t.test('a connection lost while the stems arrive is tried again', async (t) => {
    addSong('Six');
    await scanner.refreshSongFolder(path.join(dirs.aSongs, 'Band - Six'));
    fake.setMode('ok');
    let lost = false;
    intercept(t, (url) => {
      if (!url.includes('/file?name=')) return null;
      lost = true;
      const broken = new ReadableStream({
        pull: (controller) => controller.error(new TypeError('terminated')),
      });
      return new Response(broken, { status: 200 });
    });
    await runners.at(-1).start(songOf('Six').id, hostId);
    await ended('Six', 'done');
    assert.ok(lost);
    assert.strictEqual(songOf('Six').hasSeparation, true);
  });
});
