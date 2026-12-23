const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

/** The id before #1290. */
const formerId = (text) =>
  Buffer.from(text)
    .toString('base64')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 32);

function writeSong(dir, file, title, mp3 = `${file}.mp3`) {
  fs.mkdirSync(dir, { recursive: true });
  const txt = `#TITLE:${title}\n#ARTIST:Abba\n#MP3:${mp3}\n#BPM:120\n: 0 4 60 La\nE\n`;
  fs.writeFileSync(path.join(dir, `${file}.txt`), txt);
  if (!mp3.includes('/')) fs.writeFileSync(path.join(dir, mp3), 'mix');
}

const writeMeta = (dir, id) =>
  fs.writeFileSync(
    path.join(dir, 'song.json'),
    JSON.stringify({ version: 1, id, labels: { 'a.mid': 'Piano' } }),
  );

test('Songs that share a folder keep their own ids and files (#1290)', async (t) => {
  process.env.NOTES_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-shared-notes-'));
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-shared-'));
  const lib = path.join(base, 'songs');
  // its path starts with the path of the first library
  const sibling = path.join(base, 'songs2');
  fs.mkdirSync(lib);
  fs.mkdirSync(sibling);

  const { serverConfig } = require('../dist/config.js');
  serverConfig.directories.push(lib, sibling);
  const { createGalaxyServer } = require('../dist/core/app.js');
  const scanner = require('../dist/plugins/melodiq/services/scanner.js');
  const { getSongCache, scanSongs, initialScan, addOrUpdateSongInCache } = scanner;
  const app = await createGalaxyServer({ port: 3000, activePlugins: ['melodiq'] });
  await initialScan();
  const call = (method, url, body) =>
    app.request(url, {
      method,
      headers: {
        Authorization: `Bearer ${serverConfig.token}`,
        'Content-Type': 'application/json',
      },
      body: body && JSON.stringify(body),
    });
  const idOf = (title) => getSongCache().find((s) => s.title === title).id;
  const metaOf = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'song.json'), 'utf-8'));
  /** Ids of both songs, which must be different and the same after two more scans. */
  const stableIds = async (a, b) => {
    const ids = [idOf(a), idOf(b)];
    assert.notStrictEqual(ids[0], ids[1]);
    for (let i = 0; i < 2; i++) {
      await scanSongs();
      assert.deepStrictEqual([idOf(a), idOf(b)], ids);
    }
    return ids;
  };

  t.after(() => {
    serverConfig.directories = serverConfig.directories.filter((d) => d !== lib && d !== sibling);
    fs.rmSync(base, { recursive: true, force: true });
  });

  await t.test('settings saved for the second song do not move its id to the first', async () => {
    const dir = path.join(lib, 'SOS');
    writeSong(dir, 'A', 'SOS');
    writeSong(dir, 'B', 'SOS [DUET]');
    await scanSongs();
    const before = [idOf('SOS'), idOf('SOS [DUET]')];
    assert.strictEqual(
      (await call('PUT', `/api/songs/${before[1]}/meta`, { title: 'x' })).status,
      200,
    );
    assert.deepStrictEqual(await stableIds('SOS', 'SOS [DUET]'), before);
  });

  await t.test('a .txt added before the first one leaves it its stored id', async () => {
    const dir = path.join(lib, 'Waterloo');
    writeSong(dir, 'Waterloo', 'Waterloo');
    await scanSongs();
    const id = idOf('Waterloo');
    writeMeta(dir, id); // a finished download stores the id with its source
    writeSong(dir, 'Waterloo [DUET]', 'Waterloo [DUET]');
    await scanSongs();
    const [, kept] = await stableIds('Waterloo [DUET]', 'Waterloo');
    assert.strictEqual(kept, id);
    assert.deepStrictEqual(metaOf(dir).labels, { 'a.mid': 'Piano' });
  });

  await t.test('the same with the id from before the update', async () => {
    const dir = path.join(lib, 'Fernando');
    writeSong(dir, 'A', 'Eins');
    writeSong(dir, 'B', 'Zwei');
    writeMeta(dir, formerId('Abba-Zwei-Fernando'));
    await scanSongs();
    await stableIds('Eins', 'Zwei');
    const zwei = getSongCache().find((s) => s.title === 'Zwei');
    assert.strictEqual(zwei.legacyId, formerId('Abba-Zwei-Fernando'));
    assert.ok(!getSongCache().some((s) => s.id === zwei.legacyId));
  });

  await t.test('deleting the first song does not give its id to the next one', async () => {
    const dir = path.join(lib, 'Chiquitita');
    writeSong(dir, 'A', 'Un');
    writeSong(dir, 'B', 'Deux');
    writeMeta(dir, 'stored-id');
    await scanSongs();
    const other = idOf('Deux');
    assert.strictEqual((await call('DELETE', '/api/songs/stored-id')).status, 200);
    await scanSongs();
    assert.strictEqual(idOf('Deux'), other);
  });

  await t.test('deleting leaves a file in the folder of another song', async () => {
    writeSong(path.join(lib, 'Main'), 'Main', 'Main');
    writeSong(path.join(lib, 'Two'), 'X', 'Borrows', '../Main/Main.mp3');
    writeSong(path.join(lib, 'Two'), 'Y', 'Stays');
    await scanSongs();
    assert.strictEqual((await call('DELETE', `/api/songs/${idOf('Borrows')}`)).status, 200);
    assert.ok(!fs.existsSync(path.join(lib, 'Two', 'X.txt')));
    assert.ok(fs.existsSync(path.join(lib, 'Main', 'Main.mp3')));
  });

  await t.test('an update keeps the id in a library whose path starts like another', async () => {
    writeSong(path.join(sibling, 'Tee'), 'Tee', 'Tee');
    await scanSongs();
    const id = idOf('Tee');
    await addOrUpdateSongInCache(path.join(sibling, 'Tee', 'Tee.txt'));
    assert.strictEqual(idOf('Tee'), id);
  });
});
