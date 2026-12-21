const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// The origin of a downloaded song in song.json (ADR-0015, Q41)
test('song source in song.json', async (t) => {
  const notesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'song-source-notes-'));
  process.env.NOTES_DIR = notesDir;
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const {
    getSongCache,
    initialScan,
    addOrUpdateSongInCache,
  } = require('../dist/plugins/melodiq/services/scanner.js');
  const {
    readSongMeta,
    writeSongMeta,
    mergeSongMeta,
  } = require('../dist/plugins/melodiq/services/songFolder.js');
  const { rememberSource } = require('../dist/plugins/melodiq/services/downloadSource.js');
  /** As a finished download job does it. */
  const recordSongSource = (song, { usdbId = null, youtubeUrl }) =>
    rememberSource({ usdbId }, song, youtubeUrl);

  const library = fs.mkdtempSync(path.join(os.tmpdir(), 'song-source-'));
  const folder = path.join(library, 'Band - Song');
  fs.mkdirSync(folder);
  const txtPath = path.join(folder, 'Band - Song.txt');
  fs.writeFileSync(txtPath, '#TITLE:Song\n#ARTIST:Band\n#BPM:120\n: 0 4 60 La\nE\n');
  serverConfig.directories.push(library);
  const app = await createGalaxyServer({ port: 3000, activePlugins: ['melodiq'] });
  await initialScan();
  const auth = { Authorization: `Bearer ${serverConfig.token}` };
  const song = () => getSongCache().find((s) => s.title === 'Song');
  const stored = () => JSON.parse(fs.readFileSync(path.join(folder, 'song.json'), 'utf-8'));

  t.after(() => {
    serverConfig.directories = serverConfig.directories.filter((d) => d !== library);
    delete process.env.NOTES_DIR;
    fs.rmSync(library, { recursive: true, force: true });
    fs.rmSync(notesDir, { recursive: true, force: true });
  });

  await t.test('a song that was not downloaded has no source', async () => {
    assert.strictEqual(song().source, undefined);
    assert.strictEqual(fs.existsSync(path.join(folder, 'song.json')), false);
  });

  await t.test('recording a source keeps the song id and shows in the song list', async () => {
    const idBefore = song().id;
    const youtubeUrl = 'https://www.youtube.com/watch?v=abcdefghijk';
    await recordSongSource(song(), { usdbId: '12345', youtubeUrl });
    assert.deepStrictEqual(stored().source, { usdbId: '12345', youtubeUrl });
    assert.strictEqual(stored().id, idBefore);
    await addOrUpdateSongInCache(txtPath);
    assert.strictEqual(song().id, idBefore);
    assert.deepStrictEqual(song().source, { usdbId: '12345', youtubeUrl });

    const res = await app.request('/api/songs', { headers: auth });
    const listed = (await res.json()).find((s) => s.title === 'Song');
    assert.deepStrictEqual(listed.source, { usdbId: '12345', youtubeUrl });
  });

  await t.test('a later download without a USDB id keeps the stored one', async () => {
    const youtubeUrl = 'https://www.youtube.com/watch?v=zzzzzzzzzzz';
    await recordSongSource(song(), { youtubeUrl });
    assert.deepStrictEqual(stored().source, { usdbId: '12345', youtubeUrl });
  });

  await t.test('other writes of song.json keep the source', async () => {
    const meta = await readSongMeta(folder);
    await writeSongMeta(folder, mergeSongMeta(meta, { labels: { 'a.mxl': 'Lead' } }));
    assert.strictEqual(stored().source.usdbId, '12345');
    assert.strictEqual(stored().labels['a.mxl'], 'Lead');
  });

  await t.test('malformed values are not stored and not read', async () => {
    await recordSongSource(song(), { usdbId: '../x', youtubeUrl: 'javascript:alert(1)' });
    assert.strictEqual(stored().source.usdbId, '12345');
    fs.writeFileSync(
      path.join(folder, 'song.json'),
      JSON.stringify({ ...stored(), source: { usdbId: 12, youtubeUrl: 'file:///etc/passwd' } }),
    );
    assert.strictEqual((await readSongMeta(folder)).source, undefined);
    fs.writeFileSync(
      path.join(folder, 'song.json'),
      JSON.stringify({ ...stored(), source: 'usdb' }),
    );
    assert.strictEqual((await readSongMeta(folder)).source, undefined);
  });
});
