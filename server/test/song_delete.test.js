const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const txtOf = (title, headers) =>
  `#TITLE:${title}\n#ARTIST:Queen\n${headers.map((h) => `#${h}\n`).join('')}#BPM:120\n: 0 4 60 La\nE\n`;

test('Deleting a song takes only its own files (#1291)', async (t) => {
  process.env.NOTES_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-delete-notes-'));
  const lib = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-delete-'));
  const { serverConfig } = require('../dist/config.js');
  serverConfig.directories.push(lib);
  const { createGalaxyServer } = require('../dist/core/app.js');
  const {
    getSongCache,
    scanSongs,
    initialScan,
  } = require('../dist/plugins/melodiq/services/scanner.js');
  const app = await createGalaxyServer({ port: 3000, activePlugins: ['melodiq'] });
  await initialScan();

  t.after(() => {
    serverConfig.directories = serverConfig.directories.filter((d) => d !== lib);
    fs.rmSync(lib, { recursive: true, force: true });
    fs.rmSync(process.env.NOTES_DIR, { recursive: true, force: true });
  });

  /** Writes files (name -> content) into a folder of the library. */
  const write = (folder, files) => {
    const dir = path.join(lib, folder);
    fs.mkdirSync(dir, { recursive: true });
    for (const [name, content] of Object.entries(files)) {
      fs.writeFileSync(path.join(dir, name), content);
    }
  };
  const list = (folder) => fs.readdirSync(path.join(lib, folder)).sort();
  const titles = () =>
    getSongCache()
      .map((s) => s.title)
      .sort();
  /** Scans, deletes the song and scans again. */
  const deleteSong = async (title) => {
    await scanSongs();
    const song = getSongCache().find((s) => s.title === title);
    const res = await app.request(`/api/songs/${song.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${serverConfig.token}` },
    });
    assert.strictEqual(res.status, 200);
    await scanSongs();
    assert.ok(!titles().includes(title));
  };

  await t.test('solo and duet with one audio file: the duet and the audio stay', async () => {
    write('Queen - Bohemian', {
      'a.mp3': 'mix',
      'solo.txt': txtOf('Bohemian', ['MP3:a.mp3']),
      'duet.txt': txtOf('Bohemian (Duet)', ['MP3:a.mp3']),
    });
    await deleteSong('Bohemian');
    assert.deepStrictEqual(list('Queen - Bohemian'), ['a.mp3', 'duet.txt']);
    assert.ok(titles().includes('Bohemian (Duet)'));
  });

  await t.test('a folder with one song left is removed completely', async () => {
    write('Queen - Bohemian', { 'notes.pdf': 'x' });
    await deleteSong('Bohemian (Duet)');
    assert.ok(!fs.existsSync(path.join(lib, 'Queen - Bohemian')));
  });

  await t.test('an artist folder keeps its sub-folder and files of no known song', async () => {
    const midi = 'MThd';
    write('Queen', {
      'loose.txt': txtOf('Loose', ['MP3:loose.mp3', 'VOCALS:loose_(Vocals).mp3']),
      'loose.mp3': 'mix',
      'loose_(Vocals).mp3': 'stem',
      'loose.mid': midi,
      'loose.mid.marks.json': '{}',
      'song.json': JSON.stringify({ version: 1, title: 'Loose' }),
      '.separation-failure.json': '{}',
      // no #ARTIST, so it is not listed; its audio looks like an extra recording of "Loose"
      'broken.txt': '#TITLE:Broken\n#MP3:broken.mp3\n',
      'broken.mp3': 'mix',
      'broken instrumental.mp3': 'stem',
      'artist.jpg': 'img',
    });
    write('Queen/Innuendo', {
      'in.txt': txtOf('Innuendo', ['MP3:in.mp3', 'COVER:../artist.jpg']),
      'in.mp3': 'mix',
    });
    await deleteSong('Loose');
    assert.deepStrictEqual(list('Queen'), [
      'Innuendo',
      'artist.jpg',
      'broken instrumental.mp3',
      'broken.mp3',
      'broken.txt',
    ]);
    assert.deepStrictEqual(list('Queen/Innuendo'), ['in.mp3', 'in.txt']);
    assert.deepStrictEqual(titles(), ['Innuendo']);
  });

  await t.test('a .txt with Windows line ends: the media it names go with it', async () => {
    write('Crlf', {
      'a.txt': txtOf('Crlf A', ['MP3:a.mp3', 'COVER:"a.jpg"']).replaceAll('\n', '\r\n'),
      'b.txt': txtOf('Crlf B', ['MP3:b.mp3']).replaceAll('\n', '\r\n'),
      ...Object.fromEntries(['a.mp3', 'a.jpg', 'b.mp3'].map((f) => [f, 'x'])),
    });
    await deleteSong('Crlf A');
    assert.deepStrictEqual(list('Crlf'), ['b.mp3', 'b.txt']);
  });

  await t.test(
    'a separated song next to one without stems: all of its audio goes (#1310)',
    async () => {
      const stems = ['s_(Vocals).mp3', 's_(Instrumental).mp3'];
      write('One separated', {
        's.txt': txtOf('S', ['MP3:s.mp3', `VOCALS:${stems[0]}`, `INSTRUMENTAL:${stems[1]}`]),
        't.txt': txtOf('T', ['MP3:t.mp3']),
        ...Object.fromEntries(['s.mp3', 't.mp3', ...stems].map((f) => [f, 'x'])),
      });
      await deleteSong('S');
      assert.deepStrictEqual(list('One separated'), ['t.mp3', 't.txt']);
    },
  );

  await t.test('stems a .txt names go with it, those of the other song stay', async () => {
    const stems = (n) => [`MP3:${n}.mp3`, `VOCALS:${n}_v.mp3`, `INSTRUMENTAL:${n}_i.mp3`];
    write('Two', {
      'a.txt': txtOf('A', stems('a')),
      'b.txt': txtOf('B', stems('b')),
      ...Object.fromEntries(
        ['a', 'b'].flatMap((n) => [`${n}.mp3`, `${n}_v.mp3`, `${n}_i.mp3`]).map((f) => [f, 'x']),
      ),
    });
    await deleteSong('A');
    assert.deepStrictEqual(list('Two'), ['b.mp3', 'b.txt', 'b_i.mp3', 'b_v.mp3']);
  });
});
