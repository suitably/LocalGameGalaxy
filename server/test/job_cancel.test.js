const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

/** A program that writes its process id to `<name>.pid` and then runs until it is stopped. */
const HANG = (name) => [`echo $$ > "$JOB_STATE/${name}.pid"`, 'while :; do sleep 0.05; done'];

// A song or folder with "hang" in its name never ends; everything else ends at once.
const STUBS = {
  'yt-dlp': [
    'out=""; prev=""',
    'for a in "$@"; do [ "$prev" = "-o" ] && out="$a"; prev="$a"; done',
    'case "$*" in *--extract-audio*) ;; *) exit 0 ;; esac',
    'echo half > "$out.part"',
    'case "$out" in *hang*) ;; *) echo audio > "$out"; exit 0 ;; esac',
    ...HANG('yt-dlp'),
  ],
  python3: ['exit 0'],
  'audio-separator': [
    'name=$(basename "$1"); name="${name%.*}"',
    'echo i > "$7/${name}_(Instrumental)_m.mp3"',
    'case "$1" in *hang*) ;; *) echo v > "$7/${name}_(Vocals)_m.mp3"; exit 0 ;; esac',
    ...HANG('audio-separator'),
  ],
};

test('Deleting a job cancels it (#1527, #1492)', async (t) => {
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const { addOrUpdateSongInCache } = require('../dist/plugins/melodiq/services/scanner.js');

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-cancel-'));
  const bin = path.join(tmp, 'bin');
  const library = path.join(tmp, 'library');
  for (const dir of [bin, library]) fs.mkdirSync(dir);
  for (const [name, lines] of Object.entries(STUBS)) {
    const script = ['#!/bin/sh', '[ "$1" = "--version" ] && exit 0', ...lines, ''];
    fs.writeFileSync(path.join(bin, name), script.join('\n'), { mode: 0o755 });
  }
  const realPath = process.env.PATH;
  process.env.PATH = `${bin}${path.delimiter}${realPath}`;
  process.env.MODELS_DIR = path.join(tmp, 'models');
  process.env.JOB_STATE = tmp;
  const app = await createGalaxyServer({ port: 3000, activePlugins: ['melodiq'] });
  serverConfig.addDirectory(library);
  t.after(() => {
    process.env.PATH = realPath;
    serverConfig.removeDirectory(library);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  const send = async (method, url, body) => {
    const res = await app.request(url, {
      method,
      headers: {
        Authorization: `Bearer ${serverConfig.token}`,
        'Content-Type': 'application/json',
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    assert.strictEqual(res.status, 200, `${method} ${url}`);
    return res.json();
  };
  const until = async (check, what) => {
    for (const end = Date.now() + 10_000; Date.now() < end;) {
      const value = await check();
      if (value) return value;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error(`Timed out: ${what}`);
  };
  const finished = (url) =>
    until(async () => {
      const job = await send('GET', url);
      return (job.status === 'done' || job.status === 'error') && job;
    }, url);
  /** Waits until the hanging stub runs; returns its process id. */
  const pidOf = async (name) => {
    const file = path.join(tmp, `${name}.pid`);
    await until(() => fs.existsSync(file) && fs.readFileSync(file, 'utf-8').trim(), `${name} runs`);
    const pid = Number(fs.readFileSync(file, 'utf-8'));
    fs.rmSync(file);
    return pid;
  };
  const stopped = (pid) =>
    until(() => {
      try {
        process.kill(pid, 0);
        return false;
      } catch {
        return true;
      }
    }, `process ${pid} ends`);

  await t.test('downloads: the running one stops, a waiting one never starts', async () => {
    const request = (title) => ({
      artist: 'Band',
      title,
      youtubeUrl: 'https://youtu.be/aaaaaaaaaaa',
      targetDir: path.join(library, title),
      safeName: title,
    });
    const { jobIds } = await send('POST', '/api/usdb/download', [
      request('hang'),
      request('waiting'),
      request('last'),
    ]);
    const pid = await pidOf('yt-dlp');
    await send('DELETE', `/api/usdb/jobs/${jobIds[1]}`);
    await send('DELETE', `/api/usdb/jobs/${jobIds[0]}`);

    await stopped(pid);
    assert.strictEqual((await finished(`/api/usdb/status/${jobIds[2]}`)).status, 'done');
    assert.deepStrictEqual(
      (await send('GET', '/api/usdb/jobs')).map((j) => j.jobId),
      [jobIds[2]],
    );
    assert.ok(!fs.existsSync(path.join(library, 'waiting')));
    // no media, no `.txt` and no leftovers of the download
    assert.deepStrictEqual(fs.readdirSync(path.join(library, 'hang')), []);
  });

  await t.test('separations: the program stops and its partial output goes', async () => {
    const newSong = async (name) => {
      const dir = path.join(library, `${name} song`);
      fs.mkdirSync(dir);
      fs.writeFileSync(path.join(dir, `${name}.mp3`), 'x');
      const txt = `#TITLE:${name}\n#ARTIST:Band\n#MP3:${name}.mp3\n#BPM:300\n#GAP:0\n: 0 4 60 la\nE\n`;
      fs.writeFileSync(path.join(dir, 's.txt'), txt);
      return { dir, id: (await addOrUpdateSongInCache(path.join(dir, 's.txt'))).id };
    };
    const hanging = await newSong('hang');
    const next = await newSong('next');
    const { jobIds } = await send('POST', '/api/separator/job', [
      { songId: hanging.id },
      { songId: next.id },
    ]);
    const pid = await pidOf('audio-separator');
    await send('DELETE', `/api/separator/jobs/${jobIds[0]}`);

    await stopped(pid);
    const job = await finished(`/api/separator/status/${jobIds[1]}`);
    assert.strictEqual(job.status, 'done', job.error);
    // no stem and no failure mark: the song looks as before
    assert.deepStrictEqual(fs.readdirSync(hanging.dir).sort(), ['hang.mp3', 's.txt']);
  });
});
