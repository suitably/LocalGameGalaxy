const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const TXT = '#TITLE:Männer\n#ARTIST:Die Ärzte\n#BPM:100\n: 0 4 60 für\nE\n';
/** How a server before #2604 read a Windows-1252 text. */
const garble = (text) => Buffer.from(text, 'latin1').toString('utf-8');
const hash = (parts) =>
  crypto.createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0, 32);
const oldId = (folder) => hash([garble('Die Ärzte'), garble('Männer'), folder, 'song.txt']);
/** The id from before #1290, which was made of the same unread title and artist. */
const olderId = (folder) =>
  Buffer.from(`${garble('Die Ärzte')}-${garble('Männer')}-${folder}`)
    .toString('base64')
    .replace(/[^a-zA-Z0-9]/g, '')
    .substring(0, 32);

test('favourites and playlists follow a song whose umlauts are read now (#2604)', async (t) => {
  const configDir = path.dirname(path.resolve(process.env.CONFIG_PATH));
  const libs = ['a', 'b'].map((n) =>
    fs.mkdtempSync(path.join(os.tmpdir(), `melodiq-ids-encoding-${n}-`)),
  );
  const write = (lib, folder, meta) => {
    const dir = path.join(lib, folder);
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, 'song.txt'), Buffer.from(TXT, 'latin1'));
    if (meta) fs.writeFileSync(path.join(dir, 'song.json'), JSON.stringify(meta));
    return path.join(dir, 'song.txt');
  };
  const first = write(libs[0], 'Ärzte');
  // the same song in a second library had an id of its own, made of the first one's
  const copy = write(libs[1], 'Ärzte');
  const older = write(libs[0], 'Older');
  // an id that a label wrote into song.json stays what it is
  const stored = write(libs[0], 'Stored', { version: 1, id: oldId('Stored'), labels: { a: 'b' } });
  const copyOldId = hash([oldId('Ärzte'), copy]);

  const libraryFile = path.join(configDir, 'melodiq-library.json');
  const favorites = ['other', oldId('Ärzte'), olderId('Older'), oldId('Stored')];
  fs.writeFileSync(
    libraryFile,
    JSON.stringify({
      version: 1,
      favorites: { master: favorites },
      playlists: [
        { id: 'p', name: 'P', songs: [copyOldId], ownerId: 'master', shared: true, updatedAt: 5 },
      ],
    }),
  );
  const { serverConfig } = require('../dist/config.js');
  serverConfig.directories.push(...libs);
  t.after(() => {
    serverConfig.directories = serverConfig.directories.filter((d) => !libs.includes(d));
    for (const lib of libs) fs.rmSync(lib, { recursive: true, force: true });
  });

  const scanner = require('../dist/plugins/melodiq/services/scanner.js');
  const library = require('../dist/plugins/melodiq/services/songLibrary.js');
  const { updateSongTxt } = require('../dist/plugins/melodiq/services/songTxtFile.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  await createGalaxyServer({ port: 3000, activePlugins: ['melodiq'] });
  await scanner.initialScan();
  const songAt = (txtPath) => scanner.getSongCache().find((s) => s.txtPath === txtPath);

  assert.strictEqual(songAt(first).artist, 'Die Ärzte');
  assert.strictEqual(songAt(stored).id, oldId('Stored'));
  assert.deepStrictEqual(library.getFavorites('master'), [
    'other',
    ...[first, older, stored].map((txt) => songAt(txt).id),
  ]);
  const saved = JSON.parse(fs.readFileSync(libraryFile, 'utf-8'));
  assert.deepStrictEqual(saved.playlists[0].songs, [songAt(copy).id]);

  // a browser that comes after the first change, when the file is UTF-8, still finds its song
  const { id } = songAt(first);
  await updateSongTxt(first, (now) => now.replace('#BPM:100', '#BPM:101'));
  await scanner.scanSongs();
  assert.deepStrictEqual([songAt(first).id, songAt(first).garbledId], [id, oldId('Ärzte')]);
});

test('the former id is found when two bytes in a row were read as one character (#2604)', () => {
  const { songIdsOf } = require('../dist/plugins/melodiq/services/songIds.js');
  const { decodeSongTxt } = require('../dist/plugins/melodiq/services/songTxtEncoding.js');
  const cases = [
    ['Beyoncé’s', 'Beyonc\xe9\x92s'],
    ['„Spaß“', '\x84Spa\xdf\x93'],
    ['äöü', '\xe4\xf6\xfc'],
    ['Żółć', '\xaf\xf3\xb3\xe6', '#ENCODING:CP1250\n'],
  ];
  for (const [title, latin1, header = ''] of cases) {
    const bytes = Buffer.from(latin1, 'latin1');
    const read = decodeSongTxt(Buffer.concat([Buffer.from(header), bytes]));
    assert.strictEqual(read, header + title);
    const song = { title, artist: 'A', folder: 'F', txtFile: 'song.txt' };
    const before = hash(['A', bytes.toString('utf-8'), 'F', 'song.txt']);
    // before and after the first change, which makes the file UTF-8
    for (const isUtf8 of [false, true]) {
      assert.strictEqual(songIdsOf({ ...song, isUtf8 }, '').garbledId, before, title);
    }
  }
});
