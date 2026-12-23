const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

/**
 * Holds the first `fs.promises[method]` call for `target`: a scan that has read everything before
 * it and waits there, like on a slow disk. `reached` resolves when it waits, `release` lets it go.
 */
function holdAt(t, method, target) {
  const original = fs.promises[method];
  let release;
  let arrived;
  const gate = new Promise((resolve) => (release = resolve));
  const reached = new Promise((resolve) => (arrived = resolve));
  let held = false;
  fs.promises[method] = async function (file, ...args) {
    if (!held && path.resolve(String(file)) === target) {
      held = true;
      arrived();
      await gate;
    }
    return original.call(this, file, ...args);
  };
  t.after(() => {
    release();
    fs.promises[method] = original;
  });
  return { reached, release };
}

const txtOf = (title) => `#TITLE:${title}\n#ARTIST:Queen\n#BPM:120\n: 0 4 60 La\nE\n`;

test('A song scan keeps what changed while it ran (#1298)', { timeout: 20_000 }, async (t) => {
  process.env.NOTES_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-scan-notes-'));
  const lib = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-scan-'));
  const { serverConfig } = require('../dist/config.js');
  serverConfig.addDirectory(lib);
  const { createGalaxyServer } = require('../dist/core/app.js');
  const scanner = require('../dist/plugins/melodiq/services/scanner.js');
  const { getSongCache, scanSongs, initialScan } = scanner;

  for (const title of ['Changed', 'Deleted', 'Scored', 'ZZ Slow']) {
    fs.mkdirSync(path.join(lib, title));
    fs.writeFileSync(path.join(lib, title, 'song.txt'), txtOf(title));
  }
  const pair = path.join(lib, 'Pair');
  fs.mkdirSync(pair);
  for (const name of ['One', 'Two']) fs.writeFileSync(path.join(pair, `${name}.txt`), txtOf(name));

  const app = await createGalaxyServer({ port: 3000, activePlugins: ['melodiq'] });
  await initialScan();
  t.after(() => {
    serverConfig.removeDirectory(lib);
    fs.rmSync(lib, { recursive: true, force: true });
    fs.rmSync(process.env.NOTES_DIR, { recursive: true, force: true });
  });

  const auth = { Authorization: `Bearer ${serverConfig.token}` };
  const json = { ...auth, 'Content-Type': 'application/json' };
  const byTitle = (title) => getSongCache().find((s) => s.title === title);
  const request = async (method, url, init = {}) => {
    const res = await app.request(url, { method, headers: auth, ...init });
    assert.ok(res.ok, `${method} ${url}: ${res.status}`);
    return res.json();
  };
  const summary = () =>
    getSongCache()
      .map((s) => ({
        id: s.id,
        title: s.title,
        txt: s.txtContent,
        scores: s.folderScores.map((f) => f.file),
      }))
      .sort((a, b) => a.title.localeCompare(b.title));

  await t.test('delete, upload, create and change during the scan', async (t) => {
    const hold = holdAt(t, 'readdir', path.join(lib, 'ZZ Slow'));
    const scan = scanSongs();
    await hold.reached;

    await request('DELETE', `/api/songs/${byTitle('Deleted').id}`);
    await request('DELETE', `/api/songs/${byTitle('One').id}`);
    const form = new FormData();
    form.append('file', new File(['MThd'], 'sheet.mid'));
    await request('POST', `/api/songs/${byTitle('Scored').id}/files`, { body: form });
    await request('POST', '/api/songs', {
      headers: json,
      body: JSON.stringify({ title: 'Created', artist: 'Queen' }),
    });
    const edited = txtOf('Changed').replace('La', 'Lo');
    await request('PUT', `/api/songs/${byTitle('Changed').id}/txt`, {
      headers: json,
      body: JSON.stringify({ txtContent: edited }),
    });

    const during = summary();
    assert.deepStrictEqual(
      during.map((s) => s.title),
      ['Changed', 'Created', 'Scored', 'Two', 'ZZ Slow'],
    );
    hold.release();
    await scan;
    assert.deepStrictEqual(summary(), during);
    assert.deepStrictEqual(
      byTitle('Scored').folderScores.map((f) => f.file),
      ['sheet.mid'],
    );
    assert.ok(byTitle('Changed').txtContent.includes('Lo'));
    // the next scan reads the same from the disk
    await scanSongs();
    assert.deepStrictEqual(summary(), during);
  });

  await t.test('a scan that ends while a song is being deleted', async (t) => {
    const song = byTitle('Created');
    // the route holds the song of the old list when the scan replaces it; a song with its id in
    // `song.json`, as the scan waits for the folder lock of the others
    const hold = holdAt(t, 'rm', song.folder);
    const deletion = request('DELETE', `/api/songs/${song.id}`);
    await hold.reached;
    await scanSongs();
    assert.notStrictEqual(byTitle('Created'), song);
    hold.release();
    await deletion;
    assert.strictEqual(byTitle('Created'), undefined);
  });
});

test('a library that is a whole drive has its songs (#1298)', (t) => {
  // a scan reads changed folders again only when they are in a library; `D:\\` ends in a separator
  const { serverConfig } = require('../dist/config.js');
  const { libraryFor } = require('../dist/plugins/melodiq/services/songFolder.js');
  const { root } = path.parse(os.tmpdir());
  const songs = path.join(root, 'Songs');
  t.after(() => [root, songs].forEach((dir) => serverConfig.removeDirectory(dir)));
  serverConfig.addDirectory(songs);
  assert.strictEqual(libraryFor(path.join(songs, 'A')), songs);
  assert.strictEqual(libraryFor(path.join(root, 'Songs 2', 'A')), null);
  serverConfig.addDirectory(root);
  assert.strictEqual(libraryFor(path.join(root, 'Songs 2', 'A')), root);
});

test('A tabletop scan keeps what changed while it ran (#1298)', { timeout: 20_000 }, async (t) => {
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const { getGameCache, scanGames } = require('../dist/plugins/tabletop/services/scanner.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tabletop-scan-'));
  const slowDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tabletop-scan-slow-'));
  const slow = path.join(slowDir, 'slow.json');
  const game = (name, cards) => ({
    name,
    widgets: Object.fromEntries(
      Array.from({ length: cards }, (_, i) => [`c${i}`, { type: 'card' }]),
    ),
  });
  fs.writeFileSync(slow, JSON.stringify(game('Slow', 1)));
  const app = await createGalaxyServer({ port: 3000, activePlugins: ['tabletop'] });
  serverConfig.tabletopDirectories = [dir, slowDir];
  t.after(() => {
    serverConfig.tabletopDirectories = [];
    for (const d of [dir, slowDir]) fs.rmSync(d, { recursive: true, force: true });
  });
  const send = async (method, url, body) => {
    const res = await app.request(url, {
      method,
      headers: {
        Authorization: `Bearer ${serverConfig.token}`,
        'Content-Type': 'application/json',
      },
      body: body && JSON.stringify({ game: body }),
    });
    assert.ok(res.ok, `${method} ${url}: ${res.status}`);
    return res.json();
  };

  const deleted = await send('POST', '/api/tabletop/games', game('Deleted', 1));
  const changed = await send('POST', '/api/tabletop/games', game('Changed', 1));
  const { isScanning } = require('../dist/plugins/tabletop/services/scanner.js');
  while (isScanning()) await new Promise((resolve) => setTimeout(resolve, 10));

  const hold = holdAt(t, 'readFile', slow);
  const scan = scanGames();
  await hold.reached;
  await send('DELETE', `/api/tabletop/games/${deleted.id}`);
  await send('PUT', `/api/tabletop/games/${changed.id}`, game('Changed', 4));
  await send('POST', '/api/tabletop/games', game('Created', 2));
  hold.release();
  await scan;

  const listed = getGameCache()
    .map((g) => [g.name, g.cardCount])
    .sort();
  assert.deepStrictEqual(listed, [
    ['Changed', 4],
    ['Created', 2],
    ['Slow', 1],
  ]);
});
