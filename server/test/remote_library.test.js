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

// B, the other computer, is a second process; A, which lists and plays its songs, is this one.
test('the songs of another server are listed, streamed and downloaded', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'remote-library-'));
  const dirs = Object.fromEntries(
    ['aSongs', 'aState', 'bSongs', 'bNotes', 'bConfig'].map((name) => {
      fs.mkdirSync(path.join(tmp, name));
      return [name, path.join(tmp, name)];
    }),
  );
  fs.writeFileSync(path.join(dirs.bConfig, 'config.json'), '{}');
  const addSong = (root, folder, title, bytes = 200_000) => {
    const dir = path.join(root, folder);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, `${title}.txt`),
      `#TITLE:${title}\n#ARTIST:Band\n#MP3:${title}.mp3\n#YEAR:1999\n#BPM:120\n: 0 4 60 La\nE\n`,
    );
    fs.writeFileSync(path.join(dir, `${title}.mp3`), crypto.randomBytes(bytes));
    return dir;
  };
  addSong(dirs.bSongs, 'Band - Shared', 'Shared');
  fs.cpSync(dirs.bSongs, dirs.aSongs, { recursive: true });
  // nested on B: a copy lies elsewhere in A's library and still has to keep its id
  const nested = addSong(dirs.bSongs, 'Genre/Band - Nested', 'Nested');
  const big = addSong(dirs.bSongs, 'Band - Big', 'Big', 40_000_000);

  const port = await freePort();
  const linkPort = await freeLinkPort();
  const B = `http://127.0.0.1:${port}`;
  let child = null;
  const startB = async () => {
    child = spawn(process.execPath, [path.join(__dirname, '..', 'dist', 'index.js')], {
      env: {
        PATH: process.env.PATH,
        CONFIG_PATH: path.join(dirs.bConfig, 'config.json'),
        TOKEN: 'b-master-token',
        PORT: String(port),
        HOST_LINK_PORT: String(linkPort),
        MUSIC_DIR: dirs.bSongs,
        NOTES_DIR: dirs.bNotes,
        DRAWPOT_DIR: path.join(dirs.bConfig, 'drawpots'),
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
  const stopB = async (signal) => {
    if (!child) return;
    const ended = once(child, 'exit');
    if (child.kill(signal)) await ended;
    child = null;
  };
  const owner = async (url, method = 'GET', body) => {
    const res = await fetch(`${B}${url}`, {
      method,
      headers: { Authorization: 'Bearer b-master-token', 'Content-Type': 'application/json' },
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
  const { RemoteLibrary } = require('../dist/plugins/share/remote/library.js');
  const { serve } = require('@hono/node-server');
  serverConfig.directories.push(dirs.aSongs);

  const hosts = new HostStore(() => dirs.aState);
  const library = new RemoteLibrary(hosts, { pingMs: 0, revokedMs: 0 });
  const manager = new PullManager(hosts);
  const app = await createGalaxyServer({
    port: 3000,
    activePlugins: ['melodiq'],
    pullManager: manager,
    remoteLibrary: library,
  });
  await scanner.initialScan();
  const aPort = await freePort();
  const server = serve({ fetch: app.fetch, port: aPort, hostname: '127.0.0.1' });
  const A = `http://127.0.0.1:${aPort}`;
  t.after(async () => {
    server.closeAllConnections();
    server.close();
    await stopB();
    serverConfig.directories.splice(serverConfig.directories.indexOf(dirs.aSongs), 1);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  const headers = {
    Authorization: `Bearer ${serverConfig.token}`,
    'Content-Type': 'application/json',
  };
  const a = (url, { method = 'GET', body, range } = {}) =>
    fetch(`${A}${url}`, {
      method,
      headers: { ...headers, ...(range ? { Range: range } : {}) },
      body: body && JSON.stringify(body),
    });
  const list = async (query = '?remote=1&txt=0') => (await a(`/api/songs${query}`)).json();
  const titles = async () => (await list()).map((s) => s.title).sort();
  const state = async () => (await a('/api/share/remote')).json();

  const pair = async () => {
    await pairHosts({ manager, stateDir: dirs.aState, owner, port });
    await owner('/api/share/close', 'POST');
  };
  await pair();
  const hostId = hosts.list()[0].id;

  await t.test('both libraries appear, a song on both sides once and as local', async () => {
    assert.strictEqual((await state()).devices[0].state, 'online');
    const songs = await list();
    assert.deepStrictEqual(songs.map((s) => s.title).sort(), ['Big', 'Nested', 'Shared']);
    const by = Object.fromEntries(songs.map((s) => [s.title, s]));
    assert.strictEqual(by.Shared.origin, undefined);
    assert.strictEqual(by.Nested.origin.hostId, hostId);
    assert.strictEqual(by.Nested.year, '1999');
    assert.strictEqual(by.Nested.hasNotes, true);
    assert.strictEqual(by.Nested.txtContent, undefined);
    assert.strictEqual(JSON.stringify(by.Nested).includes(dirs.bSongs), false);
    // only where it is asked for: Melodiq Notes and others see this library alone
    assert.deepStrictEqual(
      (await list('?all=1&txt=0')).map((s) => s.title),
      ['Shared'],
    );
    assert.deepStrictEqual(
      (await list('?remote=1&search=nested')).map((s) => s.title),
      ['Nested'],
    );
  });

  let nestedSong;
  await t.test('its .txt and files are passed through, with ranges', async () => {
    const summary = (await list()).find((s) => s.title === 'Nested');
    nestedSong = await (await a(`/api/songs/${summary.id}`)).json();
    assert.match(nestedSong.txtContent, /#TITLE:Nested/);
    const file = fs.readFileSync(path.join(nested, 'Nested.mp3'));
    const whole = await a(nestedSong.audio);
    assert.strictEqual(whole.status, 200);
    assert.strictEqual(whole.headers.get('content-type'), 'audio/mpeg');
    assert.deepStrictEqual(Buffer.from(await whole.arrayBuffer()), file);
    const part = await a(nestedSong.audio, { range: 'bytes=1000-1999' });
    assert.strictEqual(part.status, 206);
    assert.strictEqual(part.headers.get('content-range'), `bytes 1000-1999/${file.length}`);
    assert.deepStrictEqual(Buffer.from(await part.arrayBuffer()), file.subarray(1000, 2000));
    assert.strictEqual((await a(nestedSong.audio, { range: 'bytes=999999999-' })).status, 416);
    // nothing is written here
    assert.deepStrictEqual(fs.readdirSync(dirs.aSongs), ['Band - Shared']);
  });

  await t.test('only a token opens it, and only for the files of the song', async () => {
    const url = new URL(`${A}${nestedSong.audio}`);
    url.searchParams.delete('token');
    assert.strictEqual((await fetch(url)).status, 401);
    const other = new URL(`${A}${nestedSong.audio}`);
    other.searchParams.set('path', '../../config.json');
    assert.strictEqual((await fetch(other)).status, 404);
  });

  await t.test('the owner can switch the songs of a device off', async () => {
    const put = (showSongs) =>
      a(`/api/share/pull/hosts/${hostId}`, { method: 'PUT', body: { showSongs } });
    assert.strictEqual((await put(false)).status, 200);
    assert.deepStrictEqual(await titles(), ['Shared']);
    assert.strictEqual((await a(nestedSong.audio)).status, 404);
    // connecting again keeps the choice
    await pair();
    assert.strictEqual(hosts.list()[0].showSongs, false);
    await put(true);
    await state();
    assert.deepStrictEqual(await titles(), ['Big', 'Nested', 'Shared']);
  });

  await t.test('B going away mid-stream ends the stream, takes its songs, and back', async () => {
    const summary = (await list()).find((s) => s.title === 'Big');
    const song = await (await a(`/api/songs/${summary.id}`)).json();
    const res = await a(song.audio);
    const reader = res.body.getReader();
    await reader.read();
    const before = (await state()).revision;
    await stopB('SIGKILL');
    await assert.rejects(
      async () => {
        let read = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          read += value.length;
        }
        assert.fail(
          `the stream ended as complete after ${read} of ${fs.statSync(path.join(big, 'Big.mp3')).size}`,
        );
      },
      (e) => e.code !== 'ERR_ASSERTION',
    );
    const away = await state();
    assert.strictEqual(away.devices[0].state, 'away');
    assert.strictEqual(away.devices[0].reason, 'unreachable');
    assert.ok(away.revision > before);
    assert.deepStrictEqual(await titles(), ['Shared']);
    assert.strictEqual((await a(song.audio)).status, 404);

    await startB();
    await waitFor(async () => (await titles()).length === 3, 'the songs to return');
  });

  await t.test('a downloaded song is a local one with the same id', async () => {
    const { id } = nestedSong;
    await a('/api/songs/favorites', { method: 'PUT', body: { songs: [id] } });
    const res = await a('/api/share/remote/download', { method: 'POST', body: { songId: id } });
    assert.strictEqual(res.status, 200, await res.clone().text());
    await waitFor(async () => (await state()).download?.status === 'done', 'the download');
    const songs = await list();
    const local = songs.filter((s) => s.id === id);
    assert.strictEqual(local.length, 1);
    assert.strictEqual(local[0].origin, undefined);
    assert.strictEqual(songs.length, 3);
    assert.ok(fs.existsSync(path.join(dirs.aSongs, 'Band - Nested', 'Nested.mp3')));
    scanner.scanSongs();
    await waitFor(() => !scanner.isScanning(), 'the scan');
    assert.ok(
      scanner.getSongCache().some((s) => s.id === id),
      'the id survives a scan',
    );
  });

  await t.test('a revoked scope takes its songs away', async () => {
    const { grants } = await owner('/api/share/grants');
    await owner(`/api/share/grants/${grants[0].id}`, 'DELETE');
    const after = await state();
    assert.strictEqual(after.devices[0].reason, 'revoked');
    assert.deepStrictEqual(await titles(), ['Nested', 'Shared']);
  });
});
