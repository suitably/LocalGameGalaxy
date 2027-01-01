/** One test per finding of the second security review of the host link (pull 2552). */
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');

const { linkFetch } = require('../dist/core/hostLink/client');
const { loadHostIdentity } = require('../dist/core/hostLink/identity');
const { serverConfig } = require('../dist/config');
const { hashFile } = require('../dist/plugins/share/hash');
const { stageFile } = require('../dist/plugins/share/pullClient');
const { PullManager } = require('../dist/plugins/share/pullManager');
const { registerShareKind } = require('../dist/plugins/share/kinds');
const { songShare } = require('../dist/plugins/melodiq/shareSongs');
const { planMerge } = require('../dist/plugins/share/pullMerge');
const { copyStems } = require('../dist/plugins/share/stemPull');
const { namesOnlyOwnFiles } = require('../dist/plugins/share/process/songPaths');
const { findVocalsFile } = require('../dist/plugins/melodiq/services/vocalsFile');
const { insideFolder } = require('../dist/plugins/melodiq/services/insideFolder');

const tempDir = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'host-review2-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};
const sha = (data) => crypto.createHash('sha256').update(data).digest('hex');

test('D: no way out of the folder, as an address or a YouTube id neither', async (t) => {
  for (const value of [
    'http://x/../../../../secret.mp3',
    '../a,v=abcdefghijk',
    'sub/a.mp3,v=abcdefghijk',
    '/etc/x/v=abcdefghijk',
    '\\\\evil\\s\\a.mp3',
    '//evil/s/a.mp3',
    'https://example.org/a\\b',
    'c:a.mp3',
  ]) {
    assert.equal(namesOnlyOwnFiles(`#MP3:${value}\n`), false, value);
  }
  for (const value of ['a.mp3', 'https://youtu.be/abcdefghijk', 'www.youtube.com/watch?v=abc']) {
    assert.equal(namesOnlyOwnFiles(`#VIDEO:${value}\n`), true, value);
  }
  const dir = tempDir(t);
  const folder = path.join(dir, 'song');
  fs.mkdirSync(folder);
  fs.writeFileSync(path.join(dir, 'secret.mp3'), 'x');
  fs.writeFileSync(path.join(folder, 'a.txt'), '#VOCALS:http://x/../../../secret.mp3\n');
  assert.equal(await findVocalsFile(path.join(folder, 'a.txt')), null);
  assert.equal(insideFolder(folder, '../secret.mp3'), null);
  assert.equal(insideFolder(folder, '..a.mp3'), path.join(folder, '..a.mp3'));
});

test('A: a pulled .txt that names another place is reported and not stored', async (t) => {
  const library = tempDir(t);
  serverConfig.addDirectory(library);
  t.after(() => serverConfig.removeDirectory(library));
  // as Melodiq does when it is loaded
  registerShareKind(songShare);
  const files = {
    'Bad.txt': '#TITLE:Bad\n#ARTIST:Band\n#MP3://evil/share/a.mp3\n',
    'a.mp3': 'audio',
  };
  const listed = Object.entries(files).map(([name, data]) => ({
    name,
    size: Buffer.byteLength(data),
    mtimeMs: 1,
    sha256: sha(data),
  }));
  const item = { kind: 'song', id: 'x', title: 'Bad', creator: 'Band', folder: 'Band - Bad' };
  const manager = new PullManager();
  manager.share = {
    url: 'http://127.0.0.1',
    expiresAt: Date.now() + 60_000,
    fetch: async (route) => {
      if (route.endsWith('/manifest')) {
        return Response.json({ items: [{ ...item, files: 2, bytes: 1 }] });
      }
      const name = new URL(route, 'http://x').searchParams.get('name');
      return name
        ? new Response(files[name])
        : Response.json({ ...item, bytes: 1, hash: '', files: listed });
    },
  };
  await manager.start([{ kind: 'song', id: 'x' }]);
  while (manager.status().running) await new Promise((resolve) => setTimeout(resolve, 20));
  const [state] = manager.status().items;
  assert.deepEqual(state.differs, ['Bad.txt'], state.error ?? '');
  assert.deepEqual(fs.readdirSync(path.join(library, 'Band - Bad')), ['a.mp3']);
});

test('B: an answer that never becomes one ends the request', async (t) => {
  const identity = loadHostIdentity(tempDir(t));
  const server = https.createServer({ key: identity.key, cert: identity.cert }, (req, res) => {
    if (req.url === '/upgrade') {
      req.socket.write(
        'HTTP/1.1 101 Switching Protocols\r\nUpgrade: x\r\nConnection: Upgrade\r\n\r\n',
      );
    } else if (req.url === '/101') {
      req.socket.write('HTTP/1.1 101 Switching Protocols\r\n\r\n');
    } else if (req.url === '/half') {
      res.writeHead(200);
      res.write('a');
    }
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const target = {
    address: `127.0.0.1:${server.address().port}`,
    fingerprint: identity.fingerprint,
    identity,
  };
  const short = { answerWithinMs: 300, idleMs: 300 };
  for (const route of ['/upgrade', '/101', '/silent']) {
    await assert.rejects(linkFetch(target, route, short), TypeError, route);
  }
  const half = await linkFetch(target, '/half', short);
  await assert.rejects(half.text(), TypeError);
});

test('C: only regular files are hashed, and cancel reaches the hashing', async (t) => {
  const dir = tempDir(t);
  await assert.rejects(hashFile(dir), /regular file/);
  fs.writeFileSync(path.join(dir, 'a.mp3'), 'x');
  await assert.rejects(hashFile(path.join(dir, 'a.mp3'), AbortSignal.abort()), /abort/i);
  fs.writeFileSync(path.join(dir, 'a.txt'), '#MP3:/dev/zero\n');
  const stem = { name: 'a-vocals.mp3', size: 1, mtimeMs: 1, sha256: sha('y') };
  const plan = await planMerge(dir, [stem], true);
  assert.equal(plan.stemsFit, false);
});

test('F: a file that is too large or does not fit the disk is not asked for', async (t) => {
  const dir = tempDir(t);
  let asked = 0;
  const share = { fetch: async () => (asked++, new Response('x')) };
  const item = { kind: 'song', id: 'x' };
  const stage = (size, options) =>
    stageFile(share, item, { name: 'v.mp4', size, sha256: sha('x') }, path.join(dir, 'v'), options);
  await assert.rejects(stage(9 * 1024 ** 3), /too large/);
  await assert.rejects(stage(1024, { freeBytes: async () => 1024 }), /Not enough free space/);
  assert.equal(asked, 0);
});

test('A: their .txt is not taken over with a version when it names another place', async (t) => {
  const folder = tempDir(t);
  const txtPath = path.join(folder, 'a.txt');
  const own = '#TITLE:A\n#ARTIST:Band\n#MP3:a.mp3\n';
  fs.writeFileSync(txtPath, own);
  fs.writeFileSync(path.join(folder, 'a.mp3'), 'mine');
  const files = {
    'a.txt':
      '#MP3:b.mp3\n#VOCALS:v-vocals.mp3\n#INSTRUMENTAL:v-instrumental.mp3\n#VIDEO://evil/s/v\n',
    'b.mp3': 'theirs',
    'v-vocals.mp3': 'v',
    'v-instrumental.mp3': 'i',
  };
  const listed = Object.entries(files).map(([name, data]) => ({
    name,
    size: Buffer.byteLength(data),
    mtimeMs: 1,
    sha256: sha(data),
  }));
  const item = { kind: 'song', id: 'x', title: 'A', creator: 'Band', folder: 'F', bytes: 1 };
  const share = {
    fetch: async (route) => {
      const name = new URL(route, 'http://x').searchParams.get('name');
      return name ? new Response(files[name]) : Response.json({ ...item, hash: '', files: listed });
    },
  };
  const song = { id: 'x', title: 'A', artist: 'Band', folder, txtPath };
  const options = { signal: new AbortController().signal, onProgress: () => {} };
  const result = await copyStems(share, { item, song }, 'replace', options);
  assert.deepEqual(result, { status: 'differs', differs: ['a.txt'] });
  assert.equal(fs.readFileSync(txtPath, 'utf-8'), own);
  assert.deepEqual(fs.readdirSync(folder).sort(), ['a.mp3', 'a.txt']);
});
