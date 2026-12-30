const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('A song.json that cannot be used is never written over (#2262)', async (t) => {
  const notesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'song-meta-notes-'));
  process.env.NOTES_DIR = notesDir;
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const {
    getSongCache,
    initialScan,
    scanSongs,
  } = require('../dist/plugins/melodiq/services/scanner.js');
  const { rememberSource } = require('../dist/plugins/melodiq/services/downloadSource.js');

  const library = fs.mkdtempSync(path.join(os.tmpdir(), 'song-meta-'));
  const meta = {
    version: 1,
    id: 'stored-id-1',
    title: 'My Song',
    artist: 'Me',
    labels: { 'a.mid': 'Violin', 'b.mid': 'Piano easy' },
    parts: { 'a.mid': { P1: { name: 'First' } } },
  };
  const valid = JSON.stringify(meta, null, 2);
  /** One comma is missing after an edit by hand. */
  const damaged = valid.replace('"title": "My Song",', '"title": "My Song"');
  const addFolder = (name, files) => {
    const folder = path.join(library, name);
    fs.mkdirSync(folder);
    for (const [file, content] of Object.entries(files)) {
      fs.writeFileSync(path.join(folder, file), content);
    }
    return folder;
  };
  const scores = { 'a.mid': 'MThd-a', 'b.mid': 'MThd-b' };
  const sheets = addFolder('Band - Sheets', { ...scores, 'song.json': damaged });
  const noId = addFolder('Band - No id', { ...scores, 'song.json': 'null' });
  const sung = addFolder('Band - Sung', {
    ...scores,
    'song.txt': '#TITLE:Sung\n#ARTIST:Band\n#BPM:120\n: 0 4 60 La\nE\n',
    'song.json': damaged.replace('stored-id-1', 'stored-id-2'),
  });
  const target = addFolder('Band - Target', { 'c.mid': 'MThd-c' });
  serverConfig.directories.push(library);

  const logged = [];
  const realError = console.error;
  const realReadFile = fs.promises.readFile;
  console.error = (...args) => logged.push(args.join(' '));
  t.after(() => {
    console.error = realError;
    fs.promises.readFile = realReadFile;
    serverConfig.directories = serverConfig.directories.filter((d) => d !== library);
    delete process.env.NOTES_DIR;
    fs.rmSync(library, { recursive: true, force: true });
    fs.rmSync(notesDir, { recursive: true, force: true });
  });

  const app = await createGalaxyServer({ port: 3000, activePlugins: ['melodiq'] });
  await initialScan();
  const auth = { Authorization: `Bearer ${serverConfig.token}` };
  const songIn = (folder) => getSongCache().find((s) => s.folder === folder);
  const stored = (folder) => fs.readFileSync(path.join(folder, 'song.json'), 'utf-8');
  const send = (method, url, body) =>
    app.request(url, {
      method,
      headers: { ...auth, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  const upload = (folder, name, label) => {
    const form = new FormData();
    form.append('file', new File(['MThd-new'], name));
    if (label) form.append('label', label);
    const url = `/api/songs/${songIn(folder).id}/files`;
    return app.request(url, { method: 'POST', headers: auth, body: form });
  };
  /** The answer names the file and the folder, but not where the library lies on the server. */
  const assertRefused = async (res, folder) => {
    assert.strictEqual(res.status, 500);
    const { error } = await res.json();
    assert.match(error, /song\.json/);
    assert.ok(error.includes(path.basename(folder)), error);
    assert.ok(!error.includes(library), error);
  };

  await t.test('a scan leaves the file as it is and logs file and reason', async () => {
    assert.strictEqual(stored(sheets), damaged);
    assert.strictEqual(stored(noId), 'null');
    assert.strictEqual(stored(sung), damaged.replace('stored-id-1', 'stored-id-2'));
    for (const folder of [sheets, noId, sung]) {
      const line = logged.find((l) => l.includes(path.join(folder, 'song.json')));
      assert.match(line ?? '', /JSON/, folder);
    }
  });

  await t.test('the song is listed by its folder name and keeps the id in the file', () => {
    const song = songIn(sheets);
    assert.strictEqual(song.title, 'Sheets');
    assert.strictEqual(song.artist, 'Band');
    assert.strictEqual(song.id, 'stored-id-1');
    assert.strictEqual(songIn(sung).id, 'stored-id-2');
  });

  await t.test('without a readable id, every scan gives the song the same one', async () => {
    const { id } = songIn(noId);
    assert.ok(id);
    await scanSongs();
    assert.strictEqual(songIn(noId).id, id);
    assert.strictEqual(stored(noId), 'null');
  });

  await t.test('changes are refused and name the file', async () => {
    const url = `/api/songs/${songIn(sheets).id}`;
    await assertRefused(await send('PUT', `${url}/meta`, { labels: { 'a.mid': 'X' } }), sheets);
    const parts = { P1: { name: 'X' } };
    await assertRefused(await send('PUT', `${url}/scores/a.mid/parts`, { parts }), sheets);
    assert.strictEqual(stored(sheets), damaged);
  });

  await t.test(
    'a refused upload with a name leaves no file; one without a name works',
    async () => {
      await assertRefused(await upload(sheets, 'new.mid', 'Flute'), sheets);
      assert.deepStrictEqual(fs.readdirSync(sheets).sort(), ['a.mid', 'b.mid', 'song.json']);
      assert.strictEqual((await upload(sheets, 'new.mid')).status, 200);
      assert.strictEqual(stored(sheets), damaged);
    },
  );

  await t.test('a score can still be deleted', async () => {
    const url = `/api/songs/${songIn(sheets).id}/files/new.mid`;
    assert.strictEqual((await app.request(url, { method: 'DELETE', headers: auth })).status, 200);
    assert.deepStrictEqual(fs.readdirSync(sheets).sort(), ['a.mid', 'b.mid', 'song.json']);
    assert.strictEqual(stored(sheets), damaged);
  });

  await t.test('moving into or out of the song is refused before a file moves', async () => {
    const merge = (from, into) =>
      send('POST', `/api/songs/${songIn(from).id}/merge`, { into: songIn(into).id });
    await assertRefused(await merge(sheets, target), sheets);
    await assertRefused(await merge(target, sheets), sheets);
    assert.deepStrictEqual(fs.readdirSync(sheets).sort(), ['a.mid', 'b.mid', 'song.json']);
    assert.deepStrictEqual(fs.readdirSync(target).sort(), ['c.mid', 'song.json']);
    assert.strictEqual(stored(sheets), damaged);
  });

  await t.test('a download does not store its source over the file', async () => {
    const before = stored(sung);
    await rememberSource({ usdbId: '1' }, songIn(sung), 'https://youtu.be/abcdefghijk');
    assert.strictEqual(stored(sung), before);
  });

  await t.test('a file that cannot be read stays; the next scan reads it again', async () => {
    fs.writeFileSync(path.join(sheets, 'song.json'), valid);
    const file = path.join(sheets, 'song.json');
    fs.promises.readFile = (name, ...rest) =>
      name === file
        ? Promise.reject(Object.assign(new Error(`EMFILE: open '${file}'`), { code: 'EMFILE' }))
        : realReadFile(name, ...rest);
    logged.length = 0;
    await scanSongs();
    assert.ok(logged.some((l) => l.includes(file) && l.includes('EMFILE')));
    const url = `/api/songs/${songIn(sheets).id}/meta`;
    await assertRefused(await send('PUT', url, { labels: { 'a.mid': 'X' } }), sheets);
    fs.promises.readFile = realReadFile;
    assert.strictEqual(stored(sheets), valid);

    await scanSongs();
    const song = songIn(sheets);
    assert.strictEqual(song.id, 'stored-id-1');
    assert.strictEqual(song.title, 'My Song');
    assert.deepStrictEqual(song.labels, meta.labels);
  });

  await t.test('once repaired, a label change keeps the other names', async () => {
    const res = await send('PUT', '/api/songs/stored-id-1/meta', { labels: { 'a.mid': 'Viola' } });
    assert.strictEqual(res.status, 200);
    const now = JSON.parse(stored(sheets));
    assert.deepStrictEqual(now.labels, { 'a.mid': 'Viola', 'b.mid': 'Piano easy' });
    assert.deepStrictEqual(now.parts, meta.parts);
    assert.strictEqual(now.id, 'stored-id-1');
  });

  await t.test('a merge right after a repair, without a scan, moves the names', async () => {
    const source = path.join(sheets, 'song.json');
    fs.writeFileSync(source, damaged);
    await scanSongs();
    assert.deepStrictEqual(songIn(sheets).labels, {});
    fs.writeFileSync(source, valid);
    const res = await send('POST', '/api/songs/stored-id-1/merge', { into: songIn(target).id });
    assert.strictEqual(res.status, 200);
    assert.ok(!fs.existsSync(sheets));
    const now = JSON.parse(stored(target));
    assert.deepStrictEqual(now.labels, meta.labels);
    assert.deepStrictEqual(now.parts, meta.parts);
  });
});
