const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Stand-ins: the aligner notes which audio file it was given
const STUBS = {
  'yt-dlp': [
    'out=""; prev=""',
    'for a in "$@"; do [ "$prev" = "-o" ] && out="$a"; prev="$a"; done',
    'case "$*" in *--extract-audio*) echo "new recording" > "$out" ;; esac',
  ],
  python3: ['[ "$1" = "-c" ] && exit 0', 'basename "$3" > "$ALIGNED_AUDIO"'],
  'audio-separator': [
    'name=$(basename "$1"); name="${name%.*}"',
    'echo i > "$7/${name}_(Instrumental)_m.mp3"; echo v > "$7/${name}_(Vocals)_m.mp3"',
  ],
};

const STEMS = ['s_(Instrumental)_m.mp3', 's_(Vocals)_m.mp3'];
const separated = (name) => [
  `#MP3:${name}_(Instrumental)_m.mp3`,
  `#VOCALS:${name}_(Vocals)_m.mp3`,
  `#INSTRUMENTAL:${name}_(Instrumental)_m.mp3`,
  `#ORIGINAL:${name}.mp3`,
];
const txt = (title, ...headers) =>
  [
    `#TITLE:${title}`,
    '#ARTIST:Band',
    ...headers,
    '#BPM:300',
    '#GAP:0',
    ': 0 4 60 la',
    'E',
    '',
  ].join('\n');

test('Replacing the audio drops the stems of the old recording (#1322)', async (t) => {
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const {
    addOrUpdateSongInCache,
    parseSongFile,
  } = require('../dist/plugins/melodiq/services/scanner.js');

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-replaced-'));
  const [bin, library] = ['bin', 'library'].map((d) => path.join(tmp, d));
  for (const dir of [bin, library]) fs.mkdirSync(dir);
  for (const [name, lines] of Object.entries(STUBS)) {
    const script = ['#!/bin/sh', '[ "$1" = "--version" ] && exit 0', ...lines, ''];
    fs.writeFileSync(path.join(bin, name), script.join('\n'), { mode: 0o755 });
  }
  const env = { PATH: process.env.PATH, MODELS_DIR: process.env.MODELS_DIR };
  const { autoVocalSeparation } = serverConfig;
  const alignedAudio = path.join(tmp, 'aligned');
  process.env.PATH = `${bin}${path.delimiter}${env.PATH}`;
  process.env.MODELS_DIR = path.join(tmp, 'models');
  process.env.ALIGNED_AUDIO = alignedAudio;
  const app = await createGalaxyServer({ port: 3000, activePlugins: ['melodiq'] });
  serverConfig.addDirectory(library);
  serverConfig.autoVocalSeparation = false;
  t.after(() => {
    process.env.PATH = env.PATH;
    if (env.MODELS_DIR === undefined) delete process.env.MODELS_DIR;
    else process.env.MODELS_DIR = env.MODELS_DIR;
    delete process.env.ALIGNED_AUDIO;
    serverConfig.removeDirectory(library);
    serverConfig.autoVocalSeparation = autoVocalSeparation;
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  /** Queues one job and waits for its end. */
  const run = async (queue, status, job) => {
    const headers = {
      Authorization: `Bearer ${serverConfig.token}`,
      'Content-Type': 'application/json',
    };
    const res = await app.request(queue, { method: 'POST', headers, body: JSON.stringify([job]) });
    assert.strictEqual(res.status, 200);
    const { jobIds } = await res.json();
    for (const end = Date.now() + 10_000; Date.now() < end;) {
      const now = await (await app.request(`${status}/${jobIds[0]}`, { headers })).json();
      if (now.status === 'done') return;
      assert.notStrictEqual(now.status, 'error', now.error);
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error(`Timed out: ${queue}`);
  };
  const replaceAudio = (songId, options = {}) =>
    run('/api/usdb/download', '/api/usdb/status', {
      songId,
      videoMode: 'stream',
      youtubeUrl: 'https://youtu.be/aaaaaaaaaaa',
      skipAudio: false,
      ...options,
    });
  const aiJob = (songId, type) =>
    run('/api/separator/job', '/api/separator/status', { songId, type });

  let count = 0;
  /** A folder with the given `.txt` files and other files; the first `.txt` is the song. */
  const newFolder = async (txts, files) => {
    const dir = path.join(library, `Folder ${++count}`);
    fs.mkdirSync(dir);
    for (const f of files) fs.writeFileSync(path.join(dir, f), 'old');
    for (const [f, text] of Object.entries(txts)) fs.writeFileSync(path.join(dir, f), text);
    const names = Object.keys(txts);
    const { id } = await addOrUpdateSongInCache(path.join(dir, names[0]));
    return {
      id,
      audioFiles: () => fs.readdirSync(dir).filter((f) => /\.(mp3|m4a)$/.test(f)),
      headers: (f = names[0]) => fs.readFileSync(path.join(dir, f), 'utf-8').split('\n'),
      /** What the scanner makes of a `.txt`, with file names instead of paths. */
      scan: async (f = names[0]) => {
        const song = await parseSongFile(path.join(dir, f), library);
        const name = (p) => p && path.basename(p);
        return {
          audio: name(song.audio),
          original: name(song.originalAudio),
          instrumental: name(song.instrumentalAudio),
          vocals: name(song.vocalsAudio),
          hasSeparation: song.hasSeparation,
        };
      },
    };
  };
  const unseparated = {
    audio: 's.m4a',
    original: 's.m4a',
    instrumental: null,
    vocals: null,
    hasSeparation: false,
  };

  await t.test('a separated song plays the new recording, without stems', async () => {
    const song = await newFolder({ 's.txt': txt('S', ...separated('s')) }, [
      's.mp3',
      'guitar.mp3',
      ...STEMS,
    ]);
    assert.strictEqual((await song.scan()).hasSeparation, true);
    await replaceAudio(song.id);
    assert.deepStrictEqual(await song.scan(), unseparated);
    assert.deepStrictEqual(song.audioFiles(), ['guitar.mp3', 's.m4a']);
    assert.ok(!song.headers().some((l) => /^#(VOCALS|INSTRUMENTAL|ORIGINAL)/.test(l)));
    await aiJob(song.id, 'separate');
    assert.strictEqual((await song.scan()).hasSeparation, true);
  });

  await t.test('stems named after the recording go without headers too', async () => {
    const song = await newFolder({ 's.txt': txt('S', '#MP3:s.mp3') }, ['s.mp3', ...STEMS]);
    await replaceAudio(song.id);
    assert.deepStrictEqual(await song.scan(), unseparated);
    assert.deepStrictEqual(song.audioFiles(), ['s.m4a']);
  });

  await t.test('a file that only looks like a stem stays and is not played', async () => {
    const own = 'my backing vocals.mp3';
    const song = await newFolder({ 's.txt': txt('S', ...separated('s')) }, [
      's.mp3',
      own,
      ...STEMS,
    ]);
    await replaceAudio(song.id);
    assert.deepStrictEqual(await song.scan(), unseparated);
    assert.deepStrictEqual(song.audioFiles(), [own, 's.m4a']);
    await aiJob(song.id, 'full-sync');
    assert.strictEqual(fs.readFileSync(alignedAudio, 'utf-8').trim(), 's.m4a');
  });

  await t.test('stems of another song in the folder stay', async () => {
    const others = ['z.mp3', 'z_(Instrumental)_m.mp3', 'z_(Vocals)_m.mp3'];
    const song = await newFolder(
      { 's.txt': txt('S', ...separated('s')), 'z.txt': txt('Z', ...separated('z')) },
      ['s.mp3', ...STEMS, ...others],
    );
    const before = await song.scan('z.txt');
    await replaceAudio(song.id);
    assert.deepStrictEqual(await song.scan(), unseparated);
    assert.deepStrictEqual(await song.scan('z.txt'), before);
    assert.deepStrictEqual(song.audioFiles(), ['s.m4a', ...others]);
  });

  for (const recording of ['s.mp3', 's.m4a']) {
    await t.test(`stems a duet also names stay for the duet (${recording})`, async () => {
      const headers = [...separated('s').slice(0, 3), `#ORIGINAL:${recording}`];
      const song = await newFolder(
        { 's.txt': txt('S', ...headers), 'duet.txt': txt('S [DUET]', ...headers) },
        [recording, ...STEMS],
      );
      await replaceAudio(song.id);
      assert.deepStrictEqual(await song.scan(), unseparated);
      assert.deepStrictEqual(song.audioFiles(), ['s.m4a', ...STEMS]);
      const duet = await song.scan('duet.txt');
      assert.deepStrictEqual([duet.instrumental, duet.vocals], STEMS);
    });
  }

  // `s.mp3` is removed by the download: the stems are all the sound the duet has left
  for (const name of ['track', 's']) {
    await t.test(`stems stay for a duet that shares only the recording (${name}.mp3)`, async () => {
      const stems = [`${name}_(Instrumental)_m.mp3`, `${name}_(Vocals)_m.mp3`];
      const song = await newFolder(
        { 's.txt': txt('S', ...separated(name)), 'duet.txt': txt('S [DUET]', `#MP3:${name}.mp3`) },
        [`${name}.mp3`, ...stems],
      );
      await replaceAudio(song.id);
      assert.deepStrictEqual(await song.scan(), unseparated);
      const duet = await song.scan('duet.txt');
      assert.deepStrictEqual([duet.instrumental, duet.vocals], stems);
    });
  }

  await t.test('a duet that names the overwritten recording plays the new one too', async () => {
    const headers = [...separated('s').slice(0, 3), '#ORIGINAL:s.m4a'];
    const song = await newFolder(
      { 's.txt': txt('S', ...headers), 'duet.txt': txt('S [DUET]', '#MP3:s.m4a') },
      ['s.m4a', ...STEMS],
    );
    await replaceAudio(song.id);
    assert.deepStrictEqual(await song.scan(), unseparated);
    assert.deepStrictEqual(await song.scan('duet.txt'), unseparated);
    assert.deepStrictEqual(song.audioFiles(), ['s.m4a']);
  });

  await t.test('with the audio kept the stems stay', async () => {
    const song = await newFolder({ 's.txt': txt('S', ...separated('s')) }, ['s.mp3', ...STEMS]);
    const before = await song.scan();
    await replaceAudio(song.id, { skipAudio: true });
    assert.deepStrictEqual(await song.scan(), before);
  });
});
