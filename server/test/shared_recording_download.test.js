const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// Stand-ins: each download writes other audio, the separator writes stems named after its input
const STUBS = {
  'yt-dlp': [
    'out=""; prev=""',
    'for a in "$@"; do [ "$prev" = "-o" ] && out="$a"; prev="$a"; done',
    'case "$*" in *--extract-audio*) echo "$NEW_AUDIO" > "$out" ;; esac',
  ],
  python3: ['exit 0'],
  'audio-separator': [
    'name=$(basename "$1"); name="${name%.*}"',
    'for s in Instrumental Vocals; do echo "$s of $(cat "$1")" > "$7/${name}_($s)_m.mp3"; done',
  ],
};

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

test('Replacing the audio of a song leaves a song that shares it alone (#1341)', async (t) => {
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const { SEPARATOR_JOBS } = require('../dist/plugins/melodiq/services/jobStore.js');
  const { runSeparatorJob } = require('../dist/plugins/melodiq/services/separator.js');
  const {
    addOrUpdateSongInCache,
    parseSongFile,
  } = require('../dist/plugins/melodiq/services/scanner.js');

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-shared-recording-'));
  const [bin, library] = ['bin', 'library'].map((d) => path.join(tmp, d));
  for (const dir of [bin, library]) fs.mkdirSync(dir);
  for (const [name, lines] of Object.entries(STUBS)) {
    const script = ['#!/bin/sh', '[ "$1" = "--version" ] && exit 0', ...lines, ''];
    fs.writeFileSync(path.join(bin, name), script.join('\n'), { mode: 0o755 });
  }
  const env = { PATH: process.env.PATH, MODELS_DIR: process.env.MODELS_DIR };
  const { autoVocalSeparation } = serverConfig;
  process.env.PATH = `${bin}${path.delimiter}${env.PATH}`;
  process.env.MODELS_DIR = path.join(tmp, 'models');
  const app = await createGalaxyServer({ port: 3000, activePlugins: ['melodiq'] });
  serverConfig.addDirectory(library);
  serverConfig.autoVocalSeparation = false;
  t.after(() => {
    process.env.PATH = env.PATH;
    if (env.MODELS_DIR === undefined) delete process.env.MODELS_DIR;
    else process.env.MODELS_DIR = env.MODELS_DIR;
    delete process.env.NEW_AUDIO;
    serverConfig.removeDirectory(library);
    serverConfig.autoVocalSeparation = autoVocalSeparation;
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  const waitFor = async (what, done) => {
    for (const end = Date.now() + 10_000; Date.now() < end;) {
      if (await done()) return;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error(`Timed out: ${what}`);
  };
  const download = async (job, content = 'new') => {
    process.env.NEW_AUDIO = content;
    const headers = {
      Authorization: `Bearer ${serverConfig.token}`,
      'Content-Type': 'application/json',
    };
    const body = JSON.stringify([
      {
        videoMode: 'stream',
        youtubeUrl: 'https://youtu.be/aaaaaaaaaaa',
        skipAudio: false,
        ...job,
      },
    ]);
    const res = await app.request('/api/usdb/download', { method: 'POST', headers, body });
    assert.strictEqual(res.status, 200);
    const { jobIds } = await res.json();
    await waitFor('download', async () => {
      const now = await (await app.request(`/api/usdb/status/${jobIds[0]}`, { headers })).json();
      assert.notStrictEqual(now.status, 'error', now.error);
      return now.status === 'done';
    });
  };

  let count = 0;
  /** A folder with these `.txt` and audio files (their content is their name). */
  const newFolder = async (txts, audio) => {
    const dir = path.join(library, `Folder ${++count}`);
    fs.mkdirSync(dir);
    for (const f of audio) fs.writeFileSync(path.join(dir, f), f);
    for (const [f, text] of Object.entries(txts)) fs.writeFileSync(path.join(dir, f), text);
    const ids = {};
    for (const f of Object.keys(txts)) {
      ids[f] = (await addOrUpdateSongInCache(path.join(dir, f))).id;
    }
    return {
      dir,
      ids,
      files: () => fs.readdirSync(dir).filter((f) => /\.(mp3|m4a|ogg)$/.test(f)),
      /** The audio file a song plays and what is in it. */
      plays: async (f) => {
        const { audio: file } = await parseSongFile(path.join(dir, f), library);
        return file && [path.basename(file), fs.readFileSync(file, 'utf-8').trim()];
      },
    };
  };
  const soloAndDuet = (recording, ...more) =>
    newFolder(
      {
        's.txt': txt('S', `#MP3:${recording}`),
        's [DUET].txt': txt('S [DUET]', `#MP3:${recording}`),
      },
      [recording, ...more],
    );

  for (const recording of ['s.mp3', 's.m4a', 'S.M4A']) {
    await t.test(`the duet keeps ${recording}`, async () => {
      const song = await soloAndDuet(recording);
      await download({ songId: song.ids['s.txt'] });
      assert.deepStrictEqual(await song.plays('s [DUET].txt'), [recording, recording]);
      assert.deepStrictEqual(await song.plays('s.txt'), ['s (2).m4a', 'new']);
    });
  }

  await t.test('replacing it again overwrites only the recording of the song', async () => {
    const song = await soloAndDuet('s.mp3');
    await download({ songId: song.ids['s.txt'] }, 'first');
    await download({ songId: song.ids['s.txt'] }, 'second');
    assert.deepStrictEqual(await song.plays('s.txt'), ['s (2).m4a', 'second']);
    assert.deepStrictEqual(await song.plays('s [DUET].txt'), ['s.mp3', 's.mp3']);
    assert.deepStrictEqual(song.files(), ['s (2).m4a', 's.mp3']);
  });

  await t.test('a name that another file has is not free', async () => {
    const song = await soloAndDuet('s.mp3', 's (2).ogg');
    await download({ songId: song.ids['s.txt'] });
    assert.deepStrictEqual(await song.plays('s.txt'), ['s (3).m4a', 'new']);
    assert.deepStrictEqual(song.files(), ['s (2).ogg', 's (3).m4a', 's.mp3']);
  });

  await t.test('a new song in the folder does not take the recording either', async () => {
    const song = await newFolder({ 'duet.txt': txt('S [DUET]', '#MP3:s.mp3') }, ['s.mp3']);
    await download({ artist: 'Band', title: 'S', safeName: 's', targetDir: song.dir });
    assert.deepStrictEqual(await song.plays('duet.txt'), ['s.mp3', 's.mp3']);
    assert.deepStrictEqual(await song.plays('s.txt'), ['s (2).m4a', 'new']);
  });

  await t.test('two songs with their own audio: the usual name, the old MP3 goes', async () => {
    const song = await newFolder(
      { 's.txt': txt('S', '#MP3:s.mp3'), 'z.txt': txt('Z', '#MP3:z.mp3') },
      ['s.mp3', 'z.mp3'],
    );
    await download({ songId: song.ids['s.txt'] });
    assert.deepStrictEqual(await song.plays('s.txt'), ['s.m4a', 'new']);
    assert.deepStrictEqual(song.files(), ['s.m4a', 'z.mp3']);
  });

  await t.test('auto separation splits the new recording, the stems of the duet stay', async () => {
    const stems = ['s_(Instrumental)_m.mp3', 's_(Vocals)_m.mp3'];
    const headers = [`#MP3:${stems[0]}`, `#VOCALS:${stems[1]}`, `#INSTRUMENTAL:${stems[0]}`];
    const song = await newFolder(
      {
        's.txt': txt('S', ...headers, '#ORIGINAL:s.mp3'),
        'duet.txt': txt('S [DUET]', ...headers, '#ORIGINAL:s.mp3'),
      },
      ['s.mp3', ...stems],
    );
    serverConfig.autoVocalSeparation = true;
    try {
      await download({ songId: song.ids['s.txt'], autoSeparate: true });
      const job = () => [...SEPARATOR_JOBS.values()].find((j) => j.songDir === song.dir);
      await waitFor('separation', () => {
        assert.notStrictEqual(job()?.status, 'error', job()?.error);
        return job()?.status === 'done';
      });
    } finally {
      serverConfig.autoVocalSeparation = false;
    }
    assert.deepStrictEqual(await song.plays('s.txt'), [
      's (2)_(Instrumental)_m.mp3',
      'Instrumental of new',
    ]);
    for (const file of ['s.mp3', ...stems]) {
      assert.strictEqual(fs.readFileSync(path.join(song.dir, file), 'utf-8'), file);
    }
  });

  // the job is run by hand after the download, as if it had waited in the queue until then
  for (const type of ['separate', 'full-sync']) {
    await t.test(`a job queued for the old recording changes nothing (${type})`, async () => {
      const song = await soloAndDuet('s.m4a');
      const job = {
        jobId: type,
        type,
        songId: song.ids['s.txt'],
        songDir: song.dir,
        audioFile: 's.m4a',
        txtFile: 's.txt',
        safeName: 's',
        status: 'pending',
        progress: 0,
        log: [],
        error: null,
      };
      await download({ songId: song.ids['s.txt'] });
      const before = fs.readFileSync(path.join(song.dir, 's.txt'), 'utf-8');
      await runSeparatorJob(job);
      assert.strictEqual(job.status, 'error');
      assert.match(job.error, /audio was replaced/);
      assert.strictEqual(fs.readFileSync(path.join(song.dir, 's.txt'), 'utf-8'), before);
      assert.deepStrictEqual(song.files(), ['s (2).m4a', 's.m4a']);
      // the duet still uses that recording: its own job runs
      await runSeparatorJob(Object.assign(job, { txtFile: 's [DUET].txt', error: null }));
      assert.strictEqual(job.status, 'done', job.error);
    });
  }
});
