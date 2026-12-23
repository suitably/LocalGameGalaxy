const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

/** The id of every song in the issue's example before #1290: 24 bytes of "artist-title-folder". */
const SHARED = 'UmVkIEhvdCBDaGlsaSBQZXBwZXJzLUNh';
const ARTIST = 'Red Hot Chili Peppers';

function writeSong(dir, title, { file = title, extra = '' } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const txt = `#TITLE:${title}\n#ARTIST:${ARTIST}\n#MP3:${file}.mp3\n${extra}#BPM:120\n: 0 4 60 La\nE\n`;
  fs.writeFileSync(path.join(dir, `${file}.txt`), txt);
  fs.writeFileSync(path.join(dir, `${file}.mp3`), 'mix');
}

test('Song ids are unique and stored data follows them (#1290)', async (t) => {
  process.env.NOTES_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-ids-notes-'));
  const configDir = path.dirname(path.resolve(process.env.CONFIG_PATH));
  const lib = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-ids-'));
  const copyLib = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-ids-copy-'));
  const inLib = (...p) => path.join(lib, ...p);
  const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf-8'));

  writeSong(inLib('Californication'), 'Californication');
  writeSong(inLib("Can't Stop"), "Can't Stop");
  // a label or a download wrote the old id into song.json
  const parallel = inLib('Californication Live');
  writeSong(parallel, 'Californication Live');
  fs.writeFileSync(
    path.join(parallel, 'song.json'),
    JSON.stringify({ version: 1, id: SHARED, title: 'x', artist: 'y', labels: { a: 'b' } }),
  );
  // the library file as the server wrote it before
  const libraryFile = path.join(configDir, 'melodiq-library.json');
  const oldLibrary = {
    version: 1,
    favorites: { master: ['other', SHARED, 'last'], k1: ['other'] },
    playlists: [
      { id: 'p1', name: 'P', songs: [SHARED], ownerId: 'master', shared: true, updatedAt: 5 },
    ],
  };
  fs.writeFileSync(libraryFile, JSON.stringify(oldLibrary));

  const { serverConfig } = require('../dist/config.js');
  serverConfig.directories.push(lib);
  const { createGalaxyServer } = require('../dist/core/app.js');
  const scanner = require('../dist/plugins/melodiq/services/scanner.js');
  const { getSongCache, scanSongs, initialScan, addOrUpdateSongInCache } = scanner;
  const app = await createGalaxyServer({ port: 3000, activePlugins: ['melodiq'] });
  await initialScan();
  const auth = { Authorization: `Bearer ${serverConfig.token}` };
  const call = (method, url, body) =>
    app.request(url, {
      method,
      headers: { ...auth, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
  const byTitle = (title) => getSongCache().filter((s) => s.title === title);
  const idOf = (title) => byTitle(title)[0].id;
  const del = (id) => call('DELETE', `/api/songs/${id}`);

  t.after(() => {
    serverConfig.directories = serverConfig.directories.filter((d) => d !== lib && d !== copyLib);
    for (const dir of [lib, copyLib]) fs.rmSync(dir, { recursive: true, force: true });
  });

  await t.test('songs with the same first 24 bytes get different ids', async () => {
    const songs = await (await call('GET', '/api/songs')).json();
    assert.strictEqual(songs.length, 3);
    assert.strictEqual(new Set(songs.map((s) => s.id)).size, 3);
    assert.ok(songs.every((s) => s.legacyId === SHARED && s.id !== SHARED));
  });

  await t.test('an old id in song.json is replaced, the rest of the file stays', async () => {
    const meta = readJson(path.join(parallel, 'song.json'));
    assert.strictEqual(meta.id, idOf('Californication Live'));
    assert.deepStrictEqual(meta.labels, { a: 'b' });
    const before = getSongCache().map((s) => [s.id, s.legacyId]);
    await scanSongs();
    assert.deepStrictEqual(
      getSongCache().map((s) => [s.id, s.legacyId]),
      before,
    );
    assert.ok(!fs.existsSync(inLib("Can't Stop", 'song.json')));
  });

  await t.test('old favourites and playlists open with every song that had the id', async () => {
    const all = ['Californication', 'Californication Live', "Can't Stop"].map(idOf);
    const get = async (url) => (await call('GET', `/api/melodiq/library${url}`)).json();
    const { songIds } = await get('/favorites');
    assert.strictEqual(songIds[0], 'other');
    assert.strictEqual(songIds.at(-1), 'last');
    assert.deepStrictEqual(songIds.slice(1, -1).sort(), [...all].sort());
    const [playlist] = await get('/playlists');
    assert.deepStrictEqual([...playlist.songs].sort(), [...all].sort());
    assert.strictEqual(playlist.updatedAt, 5);
    assert.deepStrictEqual(readJson(libraryFile).favorites.k1, ['other']);
    assert.deepStrictEqual(readJson(libraryFile).favorites.master, songIds);
    const backup = readJson(path.join(configDir, 'melodiq-library.before-1290.json'));
    assert.deepStrictEqual(backup, oldLibrary);
  });

  await t.test('a removed favourite does not come back with the next scan', async () => {
    const keep = [idOf("Can't Stop")];
    await call('PUT', '/api/melodiq/library/favorites', { songIds: keep });
    await scanSongs();
    const res = await (await call('GET', '/api/melodiq/library/favorites')).json();
    assert.deepStrictEqual(res.songIds, keep);
  });

  await t.test('an old id a client still sends is stored as the current ones', async () => {
    const res = await call('PUT', '/api/melodiq/library/favorites', { songIds: [SHARED] });
    const { songIds } = await res.json();
    assert.strictEqual(songIds.length, 3);
    assert.ok(!songIds.includes(SHARED));
  });

  await t.test('an old id changes the current songs of a playlist (#1314)', async () => {
    const url = '/api/melodiq/library/playlists';
    const { id } = await (await call('POST', url, { name: 'New', songs: ['x', 'y'] })).json();
    const change = async (...args) => (await (await call(...args)).json()).songs;
    const added = await change('POST', `${url}/${id}/songs`, { songs: [SHARED] });
    assert.strictEqual(added.length, 5);
    assert.ok(!added.includes(SHARED));
    const moved = await change('PUT', `${url}/${id}/songs/${SHARED}`, { before: 'x' });
    assert.deepStrictEqual(moved, [...added.slice(2), 'x', 'y']);
    const back = await change('PUT', `${url}/${id}/songs/x`, { after: SHARED });
    assert.deepStrictEqual(back, moved);
    assert.deepStrictEqual(await change('DELETE', `${url}/${id}/songs/${SHARED}`), ['x', 'y']);
    await call('DELETE', `${url}/${id}`);
  });

  await t.test('a former id opens a song only when it means one, and never deletes', async () => {
    assert.strictEqual((await call('GET', `/api/songs/${SHARED}`)).status, 404);
    writeSong(inLib('Zephyr Song'), 'Zephyr Song');
    const song = await addOrUpdateSongInCache(inLib('Zephyr Song', 'Zephyr Song.txt'));
    const res = await call('GET', `/api/songs/${song.legacyId}`);
    assert.strictEqual((await res.json()).id, song.id);
    assert.strictEqual((await del(song.legacyId)).status, 404);
    assert.ok(fs.existsSync(song.txtPath));
  });

  await t.test('deleting one song leaves the folder of the other', async () => {
    assert.strictEqual((await del(idOf("Can't Stop"))).status, 200);
    assert.ok(!fs.existsSync(inLib("Can't Stop")));
    assert.ok(fs.existsSync(inLib('Californication', 'Californication.mp3')));
    assert.strictEqual(byTitle("Can't Stop").length, 0);
    assert.strictEqual(byTitle('Californication').length, 1);
  });

  await t.test('a song with an id another one has is not deleted', async () => {
    const [song] = byTitle('Californication');
    const cache = getSongCache();
    cache.push({ ...song, title: 'Twin', folder: inLib('Zephyr Song') });
    assert.strictEqual((await del(song.id)).status, 409);
    assert.ok(fs.existsSync(song.txtPath));
    cache.pop();
  });

  await t.test('two songs in one folder: only the files of the deleted one go', async () => {
    const dir = inLib('Duet');
    writeSong(dir, 'Duet', { extra: '#COVER:cover.jpg\n' });
    writeSong(dir, 'Duet', { file: 'Duet [DUET]', extra: '#COVER:cover.jpg\n' });
    fs.writeFileSync(path.join(dir, 'cover.jpg'), 'img');
    await scanSongs();
    const songs = byTitle('Duet');
    assert.notStrictEqual(songs[0].id, songs[1].id);
    const duet = songs.find((s) => s.txtPath.includes('[DUET]'));
    assert.strictEqual((await del(duet.id)).status, 200);
    assert.deepStrictEqual(fs.readdirSync(dir).sort(), ['Duet.mp3', 'Duet.txt', 'cover.jpg']);
    await scanSongs();
    assert.strictEqual(byTitle('Duet').length, 1);
  });

  await t.test('songs in subfolders survive, the deleted one does not come back', async () => {
    writeSong(inLib('Album'), 'Outer');
    fs.writeFileSync(inLib('Album', 'song.json'), JSON.stringify({ version: 1, title: 'Outer' }));
    writeSong(inLib('Album', 'Inner'), 'Inner');
    await scanSongs();
    assert.strictEqual((await del(idOf('Outer'))).status, 200);
    assert.deepStrictEqual(fs.readdirSync(inLib('Album')), ['Inner']);
    await scanSongs();
    assert.strictEqual(byTitle('Outer').length, 0);
    assert.strictEqual(byTitle('Inner').length, 1);
  });

  await t.test('the same folder in two libraries is two songs, also after an update', async () => {
    writeSong(path.join(copyLib, 'Californication'), 'Californication');
    serverConfig.directories.push(copyLib, inLib('Album'));
    await scanSongs();
    const ids = () => byTitle('Californication').map((s) => s.id);
    const scanned = ids().sort();
    assert.strictEqual(new Set(scanned).size, 2);
    // a library directory inside another one lists its songs once
    assert.strictEqual(byTitle('Inner').length, 1);
    for (const song of byTitle('Californication')) await addOrUpdateSongInCache(song.txtPath);
    assert.deepStrictEqual(ids().sort(), scanned);
    const copy = byTitle('Californication').find((s) => s.folder.startsWith(copyLib));
    assert.strictEqual((await del(copy.id)).status, 200);
    assert.ok(fs.existsSync(inLib('Californication')));
    serverConfig.directories = serverConfig.directories.filter((d) => d !== inLib('Album'));
  });
});
