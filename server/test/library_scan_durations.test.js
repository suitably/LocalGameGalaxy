const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const { syncBuiltinESMExports } = require('node:module');
const os = require('node:os');
const path = require('node:path');

const SECONDS_PER_FRAME = 1152 / 44100;
/** An MP3 of 192 kbit/s without a Xing/Info header: its length is only known after all frames. */
const mp3 = (frames) => {
  const frame = Buffer.alloc(626);
  frame.set([0xff, 0xfb, 0xb0, 0x00]);
  return Buffer.concat(Array.from({ length: frames }, () => frame));
};

const tempDir = (t, name) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), name));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};

/** The names of the `.mp3` files opened since the last call: parsing one is all that opens it. */
const watchOpenedAudio = (t) => {
  const { open } = fs.promises;
  let opened = [];
  const replaceOpen = (fn) => {
    fs.promises.open = fn;
    syncBuiltinESMExports(); // music-metadata imports it by name
  };
  replaceOpen((file, ...rest) => {
    if (String(file).endsWith('.mp3')) opened.push(path.basename(String(file)));
    return open(file, ...rest);
  });
  t.after(() => replaceOpen(open));
  return () => {
    const names = opened.sort();
    opened = [];
    return names;
  };
};

const addSong = (library, name, frames) => {
  const dir = path.join(library, name);
  fs.mkdirSync(dir);
  const audio = path.join(dir, `${name}.mp3`);
  fs.writeFileSync(audio, mp3(frames));
  fs.writeFileSync(
    path.join(dir, 's.txt'),
    `#TITLE:${name}\n#ARTIST:A\n#BPM:300\n#MP3:${name}.mp3\n: 0 4 6 la\nE\n`,
  );
  return audio;
};

test('A library scan parses only new and changed audio (#2592)', async (t) => {
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const scanner = require('../dist/plugins/melodiq/services/scanner.js');
  const app = await createGalaxyServer({ port: 3000, activePlugins: ['melodiq'] });
  const library = tempDir(t, 'melodiq-scan-durations-');
  const a = addSong(library, 'a', 100);
  const b = addSong(library, 'b', 200);
  const opened = watchOpenedAudio(t);
  serverConfig.addDirectory(library);
  t.after(() => serverConfig.removeDirectory(library));

  const assertDurations = (expected) => {
    const frames = scanner
      .getSongCache()
      .map((s) => [s.title, Math.round(s.duration / SECONDS_PER_FRAME)]);
    assert.deepStrictEqual(Object.fromEntries(frames), expected);
  };

  await scanner.scanSongs();
  assert.deepStrictEqual(opened(), ['a.mp3', 'b.mp3']);
  assertDurations({ a: 100, b: 200 });

  await t.test('an unchanged library is not parsed again', async () => {
    await scanner.scanSongs();
    assert.deepStrictEqual(opened(), []);
    assertDurations({ a: 100, b: 200 });
  });

  await t.test('a file with another size is', async () => {
    const { atime, mtime } = fs.statSync(a);
    fs.writeFileSync(a, mp3(150));
    fs.utimesSync(a, atime, mtime);
    await scanner.scanSongs();
    assert.deepStrictEqual(opened(), ['a.mp3']);
    assertDurations({ a: 150, b: 200 });
  });

  await t.test('and so is one with another mtime', async () => {
    fs.utimesSync(b, new Date(), new Date(Date.now() + 5000));
    await scanner.scanSongs();
    assert.deepStrictEqual(opened(), ['b.mp3']);
    assertDurations({ a: 150, b: 200 });
  });

  await t.test('a video upload reads only the folder of its song', async () => {
    const before = scanner.getSongCache();
    const song = before.find((s) => s.title === 'a');
    const other = before.find((s) => s.title === 'b');
    const body = new FormData();
    body.append('video', new File(['clip'], 'clip.mp4'));
    const res = await app.request(`/api/songs/${song.id}/video`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${serverConfig.token}` },
      body,
    });
    assert.strictEqual(res.status, 200);
    assert.strictEqual(scanner.isScanning(), false);
    const after = scanner.getSongCache();
    // the song is up to date with the answer, the other one is still the same object
    assert.strictEqual(after.length, 2);
    assert.strictEqual(after.find((s) => s.id === song.id).video, path.join(library, 'a', 's.mp4'));
    assert.ok(after.includes(other));
  });
});

test('The kept audio durations (#2592)', async (t) => {
  const { audioDurations } = require('../dist/plugins/melodiq/services/audioDurations.js');
  const AudioDurations = audioDurations.constructor; // one of its own for each start and state folder
  const opened = watchOpenedAudio(t);
  const library = tempDir(t, 'melodiq-durations-library-');
  const a = addSong(library, 'a', 100);
  const b = addSong(library, 'b', 200);

  /** One scan of a server that just started with this state folder; the files it had to parse. */
  const scanAfterStart = async (state, files, unread = []) => {
    const durations = new AudioDurations(() => state);
    durations.startScan();
    for (const file of files) assert.ok((await durations.read(file)) > 0);
    await durations.endScan(unread);
    return opened();
  };
  const stored = (state) => path.join(state, 'melodiq-durations.json');
  const storedFiles = (state) =>
    Object.keys(JSON.parse(fs.readFileSync(stored(state), 'utf-8')).files);

  await t.test('survive a restart', async (t) => {
    const state = tempDir(t, 'melodiq-durations-');
    assert.deepStrictEqual(await scanAfterStart(state, [a, b]), ['a.mp3', 'b.mp3']);
    assert.deepStrictEqual(await scanAfterStart(state, [a, b]), []);
    assert.deepStrictEqual(fs.readdirSync(state), ['melodiq-durations.json']);
  });

  await t.test('are not written again when nothing changed', async (t) => {
    const state = tempDir(t, 'melodiq-durations-');
    await scanAfterStart(state, [a, b]);
    const { ino } = fs.statSync(stored(state));
    await scanAfterStart(state, [a, b]);
    assert.strictEqual(fs.statSync(stored(state)).ino, ino);
  });

  await t.test('of a file the scan did not meet are dropped', async (t) => {
    const state = tempDir(t, 'melodiq-durations-');
    await scanAfterStart(state, [a, b]);
    await scanAfterStart(state, [b]);
    assert.deepStrictEqual(storedFiles(state), [b]);
  });

  await t.test('stay while their library cannot be read, e.g. is not mounted', async (t) => {
    const state = tempDir(t, 'melodiq-durations-');
    await scanAfterStart(state, [a, b]);
    await scanAfterStart(state, [], [library]);
    assert.deepStrictEqual(await scanAfterStart(state, [a, b]), []);
  });

  for (const [name, content] of [
    ['half a file', '{"version":1,"files":{"'],
    ['null', 'null'],
    ['another version', JSON.stringify({ version: 2, files: {} })],
    ['entries of another shape', null],
  ]) {
    await t.test(`damaged (${name}) are read from the audio again`, async (t) => {
      const state = tempDir(t, 'melodiq-durations-');
      const { size, mtimeMs } = fs.statSync(b);
      const files = { [a]: null, [b]: { size, mtimeMs, duration: 'long' } };
      fs.writeFileSync(stored(state), content ?? JSON.stringify({ version: 1, files }));
      assert.deepStrictEqual(await scanAfterStart(state, [a, b]), ['a.mp3', 'b.mp3']);
      assert.deepStrictEqual(await scanAfterStart(state, [a, b]), []);
    });
  }

  await t.test('that cannot be saved do not fail the scan', async (t) => {
    const state = path.join(tempDir(t, 'melodiq-durations-'), 'file');
    fs.writeFileSync(state, '');
    assert.deepStrictEqual(await scanAfterStart(state, [a]), ['a.mp3']);
  });

  await t.test('a missing file and a link have none', async (t) => {
    const durations = new AudioDurations(() => tempDir(t, 'melodiq-durations-'));
    assert.strictEqual(await durations.read(path.join(library, 'gone.mp3')), 0);
    assert.strictEqual(await durations.read('https://example.org/x.mp3'), 0);
  });
});
