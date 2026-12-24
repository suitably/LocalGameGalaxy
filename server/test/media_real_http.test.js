const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

// Real HTTP requests against a listening server: `app.request()` never runs the Node adapter, so it
// passed while the server crashed with "ReadableStream is already closed" (#1272). That error is
// thrown outside any promise; the test runner turns such an uncaught exception into a failure.
// Whether it hits depends on timing: ten parallel requests dropped at the headers hit it nearly
// always, a single request at a time in roughly one of ten.

const ROUNDS = 150;

/** Sends one request; `abortOn` drops the connection at the headers or at the first bytes. */
function send(url, { method = 'GET', headers = {}, abortOn = null } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(url, { method, headers, agent: false }, (res) => {
      const chunks = [];
      if (abortOn === 'headers') req.destroy();
      res.on('data', (chunk) => {
        chunks.push(chunk);
        if (abortOn) req.destroy();
      });
      res.on('error', (e) => (abortOn ? undefined : reject(e)));
      res.on('close', () =>
        resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }),
      );
    });
    req.on('error', (e) => (abortOn ? resolve(null) : reject(e)));
    req.end();
  });
}

/** Runs `job` ROUNDS times, `parallel` at once. */
async function repeat(job, parallel = 1) {
  for (let done = 0; done < ROUNDS; done += parallel) {
    await Promise.all(Array.from({ length: parallel }, job));
  }
}

/** How many descriptors this process holds on files below `dir` (Linux only). */
function openFiles(dir) {
  return fs.readdirSync('/proc/self/fd').filter((fd) => {
    try {
      return fs.readlinkSync(`/proc/self/fd/${fd}`).startsWith(dir);
    } catch {
      return false; // closed meanwhile
    }
  }).length;
}

async function assertFilesClosed(dir) {
  if (process.platform !== 'linux') return;
  const deadline = Date.now() + 5000;
  while (openFiles(dir) > 0 && Date.now() < deadline) await new Promise((r) => setTimeout(r, 20));
  assert.strictEqual(openFiles(dir), 0, 'every served file is closed again');
}

test('Song files over real HTTP (#1272)', async (t) => {
  const notesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-notes-empty-'));
  process.env.NOTES_DIR = notesDir;
  const { serve } = require('@hono/node-server');
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const { getSongCache, initialScan } = require('../dist/plugins/melodiq/services/scanner.js');

  const library = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-http-')));
  const songDir = path.join(library, 'Band - Song');
  fs.mkdirSync(songDir);
  fs.writeFileSync(
    path.join(songDir, 'Song.txt'),
    '#TITLE:Song\n#ARTIST:Band\n#MP3:Song.mp3\n#BPM:120\n: 0 4 60 La\nE\n',
  );
  const small = Buffer.alloc(60_000, 'song file ');
  const large = Buffer.alloc(8_000_000, 'large file ');
  const smallPath = path.join(songDir, 'Song.mp3');
  const largePath = path.join(songDir, 'Large.mp3');
  fs.writeFileSync(smallPath, small);
  fs.writeFileSync(largePath, large);
  serverConfig.directories.push(library);

  const app = await createGalaxyServer({ port: 0, activePlugins: ['melodiq'] });
  await initialScan();
  const song = getSongCache().find((s) => s.title === 'Song');
  const server = await new Promise((resolve) => {
    const s = serve({ fetch: app.fetch, port: 0, hostname: '127.0.0.1' }, () => resolve(s));
  });
  const base = `http://127.0.0.1:${server.address().port}`;
  const query = `token=${serverConfig.token}`;
  const media = (file) => `${base}/media?path=${encodeURIComponent(file)}&${query}`;
  const archive = `${base}/api/songs/${song.id}/archive?${query}`;

  t.after(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    serverConfig.directories = serverConfig.directories.filter((d) => d !== library);
    delete process.env.NOTES_DIR;
    fs.rmSync(library, { recursive: true, force: true });
    fs.rmSync(notesDir, { recursive: true, force: true });
  });

  await t.test('full files arrive complete', async () => {
    await repeat(async () => {
      const res = await send(media(smallPath));
      assert.strictEqual(res.status, 200);
      assert.ok(res.body.equals(small));
    });
    const res = await send(media(largePath));
    assert.ok(res.body.equals(large));
    await assertFilesClosed(library);
  });

  await t.test('ranges arrive complete', async () => {
    await repeat(async () => {
      const res = await send(media(smallPath), { headers: { Range: 'bytes=100-1099' } });
      assert.strictEqual(res.status, 206);
      assert.strictEqual(res.headers['content-range'], `bytes 100-1099/${small.length}`);
      assert.ok(res.body.equals(small.subarray(100, 1100)));
    });
    await assertFilesClosed(library);
  });

  await t.test('a client that hangs up does no harm and leaves no file open', async () => {
    for (const file of [smallPath, largePath]) {
      await repeat(() => send(media(file), { abortOn: 'headers' }), 10);
      await repeat(() => send(media(file), { abortOn: 'data' }));
    }
    await assertFilesClosed(library);
  });

  await t.test('HEAD answers with the headers and leaves no file open', async () => {
    const res = await send(media(smallPath), { method: 'HEAD' });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.headers['content-length'], String(small.length));
    assert.strictEqual(res.headers['accept-ranges'], 'bytes');
    const range = await send(media(smallPath), {
      method: 'HEAD',
      headers: { Range: 'bytes=0-9' },
    });
    assert.strictEqual(range.status, 206);
    assert.strictEqual(range.headers['content-length'], '10');
    const zip = await send(archive, { method: 'HEAD' });
    assert.strictEqual(zip.status, 200);
    assert.ok(Number(zip.headers['content-length']) > small.length + large.length);
    await assertFilesClosed(library);
  });

  await t.test('the song folder ZIP arrives complete, also after aborted downloads', async () => {
    await repeat(() => send(archive, { abortOn: 'headers' }), 10);
    await repeat(() => send(archive, { abortOn: 'data' }));
    for (let i = 0; i < 10; i++) {
      const res = await send(archive);
      assert.strictEqual(res.status, 200);
      assert.strictEqual(res.body.length, Number(res.headers['content-length']));
    }
    await assertFilesClosed(library);
  });

  assert.strictEqual((await fetch(`${base}/health`)).status, 200, 'the server still answers');
});
