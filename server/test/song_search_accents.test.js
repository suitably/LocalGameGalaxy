const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('GET /api/songs?search= finds a name with or without its accents (#2437, #2483)', async (t) => {
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const { initialScan } = require('../dist/plugins/melodiq/services/scanner.js');

  const library = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-accents-'));
  const addFile = (folder, file, content) => {
    fs.mkdirSync(path.join(library, folder));
    fs.writeFileSync(path.join(library, folder, file), content);
  };
  const addSong = (folder, title, artist, extra = '') =>
    addFile(
      folder,
      'song.txt',
      `#TITLE:${title}\n#ARTIST:${artist}\n${extra}#BPM:120\n: 0 4 60 La\nE\n`,
    );
  addSong('1', 'Halo', 'Beyoncé', '#GENRE:R&B\n#LANGUAGE:English\n');
  addSong('2', 'Ace of Spades', 'Motörhead');
  // Separate accent characters, as in files from a Mac.
  addSong('3', 'Männer'.normalize('NFD'), 'Herbert Grönemeyer'.normalize('NFD'));
  addSong('4', 'Heart of Hearts', '!!!');
  // Sheet music only: the title comes from song.json.
  addFile(
    '5',
    'song.json',
    JSON.stringify({ version: 1, id: 'cafe', title: 'Café', artist: 'Zoë' }),
  );
  // Letters Unicode does not split into a base letter and an accent.
  addSong('6', 'Eple', 'Røyksopp');
  addSong('7', 'Auf der Straße', 'Die Toten');
  addSong('8', 'Ænema', 'Tool');
  addSong('9', 'Comme des enfants', 'Cœur de pirate');
  addSong('10', 'Łzy', 'Đorđe');
  serverConfig.directories.push(library);
  t.after(() => {
    serverConfig.directories = serverConfig.directories.filter((d) => d !== library);
    fs.rmSync(library, { recursive: true, force: true });
  });

  const app = await createGalaxyServer({ port: 3000, activePlugins: ['melodiq'] });
  await initialScan();
  const headers = { Authorization: `Bearer ${serverConfig.token}` };

  for (const [query, titles] of [
    ['Beyoncé', ['Halo']],
    ['Beyonce', ['Halo']],
    ['Motorhead', ['Ace of Spades']],
    ['Männer', ['Männer']],
    ['halo beyonce', ['Halo']],
    ['english', ['Halo']],
    ['zoe cafe', ['Café']],
    ['Royksopp', ['Eple']],
    ['RØYKSOPP', ['Eple']],
    ['Strasse', ['Auf der Straße']],
    ['STRAẞE', ['Auf der Straße']],
    ['Aenema', ['Ænema']],
    ['Coeur', ['Comme des enfants']],
    ['Lzy', ['Łzy']],
    ['Dorde', ['Łzy']],
    ['!!!', ['Heart of Hearts']],
    ['beyonce spades', []],
  ]) {
    await t.test(query, async () => {
      const url = `/api/songs?all=1&txt=0&search=${encodeURIComponent(query)}`;
      const songs = await (await app.request(url, { headers })).json();
      assert.deepStrictEqual(
        songs.map((s) => s.title.normalize('NFC')),
        titles,
      );
    });
  }
});
