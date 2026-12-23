const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const txtOf = (title, headers) =>
  `#TITLE:${title}\n#ARTIST:Queen\n${headers.map((h) => `#${h}\n`).join('')}#BPM:120\n: 0 4 60 La\nE\n`;

const STEMS_OF_A = ['a_(Instrumental).mp3', 'a_(Vocals).mp3'];
const NAMES_STEMS_OF_A = ['VOCALS:a_(Vocals).mp3', 'INSTRUMENTAL:a_(Instrumental).mp3'];

test('Songs in one folder keep their own audio (#1310)', async (t) => {
  const lib = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-shared-audio-'));
  const { serverConfig } = require('../dist/config.js');
  serverConfig.directories.push(lib);
  const {
    addOrUpdateSongInCache,
    refreshSongFolder,
  } = require('../dist/plugins/melodiq/services/scanner.js');

  t.after(() => {
    serverConfig.directories = serverConfig.directories.filter((d) => d !== lib);
    fs.rmSync(lib, { recursive: true, force: true });
  });

  const nameOf = (file) => file && path.basename(file);
  const audioOf = (song) => ({
    original: nameOf(song.originalAudio),
    vocals: nameOf(song.vocalsAudio),
    instrumental: nameOf(song.instrumentalAudio),
    separated: song.hasSeparation,
  });
  const separated = (original) => ({
    original,
    vocals: 'a_(Vocals).mp3',
    instrumental: 'a_(Instrumental).mp3',
    separated: true,
  });
  const notSeparated = (original) => ({
    original,
    vocals: null,
    instrumental: null,
    separated: false,
  });

  /** Writes a folder with these audio files and `.txt` files; returns its songs by title. */
  const scan = async (folder, audio, txts) => {
    const dir = path.join(lib, folder);
    fs.mkdirSync(dir);
    for (const file of audio) fs.writeFileSync(path.join(dir, file), 'x');
    for (const [name, content] of Object.entries(txts)) {
      fs.writeFileSync(path.join(dir, name), content);
    }
    const songs = await refreshSongFolder(dir);
    return Object.fromEntries(songs.map((s) => [s.title, s]));
  };

  await t.test('two songs, one separated: the other one has no stems', async () => {
    const { A, B } = await scan('two', ['a.mp3', 'b.mp3', ...STEMS_OF_A], {
      'a.txt': txtOf('A', ['MP3:a.mp3', ...NAMES_STEMS_OF_A]),
      'b.txt': txtOf('B', ['MP3:b.mp3']),
    });
    assert.deepStrictEqual(audioOf(A), separated('a.mp3'));
    assert.deepStrictEqual(audioOf(B), notSeparated('b.mp3'));
    assert.deepStrictEqual(B.recordings, [], 'the audio of A is no extra recording of B');

    const alone = await addOrUpdateSongInCache(B.txtPath);
    assert.deepStrictEqual(audioOf(alone), notSeparated('b.mp3'), 'read without its folder');
  });

  await t.test('headers as the separator writes them, Windows line ends', async () => {
    const { A, B } = await scan('written', ['a.mp3', 'b.mp3', ...STEMS_OF_A], {
      'a.txt': txtOf('A', [
        'MP3:a_(Instrumental).mp3',
        ...NAMES_STEMS_OF_A,
        'ORIGINAL:a.mp3',
      ]).replaceAll('\n', '\r\n'),
      'b.txt': txtOf('B', ['MP3:b.mp3']),
    });
    assert.deepStrictEqual(audioOf(A), separated('a.mp3'));
    assert.deepStrictEqual(audioOf(B), notSeparated('b.mp3'));
  });

  await t.test('a .txt that is no song (no #ARTIST) keeps its stems too', async () => {
    const { B } = await scan('broken', ['a.mp3', 'b.mp3', ...STEMS_OF_A], {
      'a.txt': ['#TITLE:A', '#MP3:a.mp3', ...NAMES_STEMS_OF_A.map((h) => `#${h}`)].join('\n'),
      'b.txt': txtOf('B', ['MP3:b.mp3']),
    });
    assert.deepStrictEqual(audioOf(B), notSeparated('b.mp3'));
  });

  await t.test('stems of its own: the original is the #MP3, not the first file', async () => {
    const { A, B } = await scan('own', ['a.mp3', 'b.mp3', 'b_v.mp3', 'b_i.mp3'], {
      'a.txt': txtOf('A', ['MP3:a.mp3']),
      'b.txt': txtOf('B', ['MP3:b.mp3', 'VOCALS:b_v.mp3', 'INSTRUMENTAL:b_i.mp3']),
    });
    assert.deepStrictEqual(audioOf(A), notSeparated('a.mp3'));
    assert.strictEqual(nameOf(B.originalAudio), 'b.mp3');
  });

  await t.test('solo and duet with the same #MP3 share the stems', async () => {
    const { Solo, Duet } = await scan('duet', ['a.mp3', ...STEMS_OF_A], {
      'solo.txt': txtOf('Solo', ['MP3:a.mp3', ...NAMES_STEMS_OF_A]),
      'duet.txt': txtOf('Duet', ['MP3:a.mp3']),
    });
    assert.deepStrictEqual(audioOf(Solo), separated('a.mp3'));
    assert.deepStrictEqual(audioOf(Duet), separated('a.mp3'));
  });

  await t.test('they still do after the separator changed the #MP3 of one', async () => {
    const { Duet } = await scan('duet-written', ['a.mp3', ...STEMS_OF_A], {
      'solo.txt': txtOf('Solo', [
        'MP3:a_(Instrumental).mp3',
        ...NAMES_STEMS_OF_A,
        'ORIGINAL:a.mp3',
      ]),
      'duet.txt': txtOf('Duet', ['MP3:a.mp3']),
    });
    assert.deepStrictEqual(audioOf(Duet), separated('a.mp3'));
  });

  await t.test('one song: stems and original are found by name', async () => {
    const files = ['a.mp3', ...STEMS_OF_A];
    const { Mix } = await scan('mix', files, { 'x.txt': txtOf('Mix', ['MP3:a.mp3']) });
    assert.deepStrictEqual(audioOf(Mix), separated('a.mp3'));
    const { Karaoke } = await scan('karaoke', files, {
      'x.txt': txtOf('Karaoke', ['MP3:a_(Instrumental).mp3']),
    });
    assert.deepStrictEqual(audioOf(Karaoke), separated('a.mp3'));
  });

  await t.test('an #MP3 without lead vocals under another name is not the original', async () => {
    const originalOf = async (folder, mp3) => {
      const { X } = await scan(folder, [mp3, 'x.mp3', 'x_v.mp3'], {
        'x.txt': txtOf('X', [`MP3:${mp3}`, 'VOCALS:x_v.mp3']),
      });
      return nameOf(X.originalAudio);
    };
    assert.strictEqual(await originalOf('no-vocals', 'no_vocals.mp3'), 'x.mp3');
    assert.strictEqual(await originalOf('karaoke-mix', 'a (Karaoke).mp3'), 'x.mp3');
  });
});
