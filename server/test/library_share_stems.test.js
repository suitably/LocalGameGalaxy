const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const http = require('node:http');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');

const {
  addStemHeaders,
  freeName,
  stemCandidates,
  takenTxt,
  theirTxtFile,
  theirVersion,
} = require('../dist/plugins/share/stemMatch.js');

const files = (...names) => names.map((name) => ({ name, size: 1, mtimeMs: 0, sha256: name }));
const lines = (...headers) => `${headers.join('\n')}\n: 0 4 60 La\nE\n`;

test('stem matching', async (t) => {
  await t.test('only songs both have by id, with stems there and none here', () => {
    const song = (id, more) => ({ id, karaoke: true, txtPath: `/s/${id}.txt`, ...more });
    const item = (id, more) => ({ kind: 'song', id, stems: true, ...more });
    const songs = [
      song('a'),
      song('b', { hasSeparation: true }),
      song('c'),
      song('d', { karaoke: false, txtPath: '' }),
      song('e', { legacyId: 'former' }),
    ];
    const manifest = [
      item('a'),
      item('b'),
      item('c', { stems: undefined }),
      item('d'),
      item('former'),
      item('unknown'),
      item('a', { kind: 'tabletop' }),
    ];
    assert.deepStrictEqual(
      stemCandidates(songs, manifest).map((c) => c.song.id),
      ['a'],
    );
  });

  await t.test('their .txt is the one named like ours, else the only one', () => {
    const two = files('Song.txt', 'Song [DUET].txt');
    assert.strictEqual(theirTxtFile(two, 'song [duet].txt').name, 'Song [DUET].txt');
    assert.strictEqual(theirTxtFile(two, 'Other.txt'), null);
    assert.strictEqual(theirTxtFile(files('Song.txt'), 'Other.txt').name, 'Song.txt');
  });

  await t.test('their version needs the recording and both stems', () => {
    const all = files('s.txt', 'r.mp3', 'x_(Vocals).mp3', 'x_(Instrumental).mp3');
    const named = lines(
      '#MP3:x_(Instrumental).mp3',
      '#ORIGINAL:r.mp3',
      '#VOCALS:x_(Vocals).mp3',
      '#INSTRUMENTAL:x_(Instrumental).mp3',
    );
    const names = (v) => v && [v.recording.name, v.vocals.name, v.instrumental.name];
    const expected = ['r.mp3', 'x_(Vocals).mp3', 'x_(Instrumental).mp3'];
    assert.deepStrictEqual(names(theirVersion(all, named)), expected);
    // without headers the stems are found by name
    assert.deepStrictEqual(names(theirVersion(all, lines('#MP3:r.mp3'))), expected);
    // an empty header says there are none, and only the instrumental is no full recording
    assert.strictEqual(theirVersion(all, lines('#MP3:r.mp3', '#VOCALS:')), null);
    assert.strictEqual(theirVersion(all, lines('#MP3:x_(Instrumental).mp3')), null);
    assert.strictEqual(theirVersion(files('s.txt', 'r.mp3'), named), null);
    const duet = [...all, ...files('d.txt')];
    assert.strictEqual(theirVersion(duet, lines('#MP3:r.mp3')), null);
  });

  await t.test('free names never hit a taken one', () => {
    const taken = new Set(['a.mp3', 'a (2).mp3', 'stems/v.mp3']);
    assert.strictEqual(
      freeName('b.mp3', (n) => taken.has(n)),
      'b.mp3',
    );
    assert.strictEqual(
      freeName('a.mp3', (n) => taken.has(n)),
      'a (3).mp3',
    );
    assert.strictEqual(
      freeName('stems/v.mp3', (n) => taken.has(n)),
      'stems/v (2).mp3',
    );
  });

  await t.test('headers', () => {
    const names = { recording: 'r.mp3', vocals: 'v.mp3', instrumental: 'i.mp3' };
    assert.deepStrictEqual(addStemHeaders(names, false), {
      VOCALS: 'v.mp3',
      INSTRUMENTAL: 'i.mp3',
    });
    assert.strictEqual(addStemHeaders(names, true).MP3, 'i.mp3');
    const theirs = lines(
      '#TITLE:SONG',
      '#ARTIST:BAND',
      '#MP3:theirs.mp3',
      '#VIDEO:theirs.mp4',
      '#COVER:theirs.jpg',
      '#GAP:500',
    );
    const ours = lines('#TITLE:Song', '#MP3:old.mp3', '#VIDEO:mine.mp4', '#VIDEOGAP:2');
    const taken = takenTxt(theirs, ours, { title: 'Song', artist: 'Band' }, names);
    for (const header of [
      '#TITLE:Song',
      '#ARTIST:Band',
      '#MP3:r.mp3',
      '#VIDEO:mine.mp4',
      '#VIDEOGAP:2',
      '#GAP:500',
      '#VOCALS:v.mp3',
      '#INSTRUMENTAL:i.mp3',
    ]) {
      assert.ok(taken.split('\n').includes(header), header);
    }
    assert.doesNotMatch(taken, /theirs/);
  });
});

const freePort = () =>
  new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });

const waitFor = async (check, what, timeoutMs = 15000) => {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`Timed out waiting for ${what}`);
};

// Server A is a second process with its own config and library; server B is this process.
test('Separated versions between two server processes on localhost', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'share-stems-'));
  const dirs = Object.fromEntries(
    ['aSongs', 'aNotes', 'aConfig', 'bSongs', 'bNotes'].map((name) => {
      fs.mkdirSync(path.join(tmp, name));
      return [name, path.join(tmp, name)];
    }),
  );
  fs.writeFileSync(path.join(dirs.aConfig, 'config.json'), '{}');

  const txt = (title, ...headers) =>
    lines(`#TITLE:${title}`, '#ARTIST:Band', '#BPM:120', ...headers);
  const write = (root, folder, content) => {
    fs.mkdirSync(path.join(root, folder), { recursive: true });
    for (const [name, data] of Object.entries(content)) {
      fs.writeFileSync(path.join(root, folder, name), data);
    }
  };
  const separated = (title, recording) => ({
    'Song.txt': txt(
      title,
      '#MP3:Song_(Instrumental).mp3',
      '#ORIGINAL:Song.mp3',
      '#VOCALS:Song_(Vocals).mp3',
      '#INSTRUMENTAL:Song_(Instrumental).mp3',
      '#GAP:500',
    ),
    'Song.mp3': recording,
    'Song_(Vocals).mp3': `${title} vocals`,
    'Song_(Instrumental).mp3': `${title} instrumental`,
    'cover.jpg': 'their cover',
  });
  const plain = (title, recording) => ({
    'Song.txt': txt(title, '#MP3:Song.mp3', '#GAP:100'),
    'Song.mp3': recording,
  });

  // same recording, another recording, stems nowhere, another folder name, no .txt here
  write(dirs.aSongs, 'Same', separated('Same', 'recording 1'));
  write(dirs.bSongs, 'Same', plain('Same', 'recording 1'));
  write(dirs.aSongs, 'Other', separated('Other', 'their cut'));
  write(dirs.bSongs, 'Other', plain('Other', 'my cut'));
  write(dirs.aSongs, 'Plain', plain('Plain', 'p'));
  write(dirs.bSongs, 'Plain', plain('Plain', 'p'));
  write(dirs.aSongs, 'Their folder', separated('Moved', 'm'));
  write(dirs.bSongs, 'My folder', plain('Moved', 'm'));
  write(dirs.aSongs, 'Sheet', separated('Sheet', 's'));
  write(dirs.bSongs, 'Sheet', { 'Sheet.mid': 'midi' });

  const port = await freePort();
  const A = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'dist', 'index.js')], {
    env: {
      PATH: process.env.PATH,
      CONFIG_PATH: path.join(dirs.aConfig, 'config.json'),
      TOKEN: 'a-master-token',
      PORT: String(port),
      MUSIC_DIR: dirs.aSongs,
      NOTES_DIR: dirs.aNotes,
      DRAWPOT_DIR: path.join(dirs.aConfig, 'drawpots'),
      PLUGINS: 'melodiq',
      NO_BROWSER: 'true',
    },
    stdio: 'ignore',
  });

  // Passes requests on to A; while `stall` matches a URL, its answer never ends.
  let stall = null;
  let stalled = 0;
  const proxy = http.createServer((req, res) => {
    const upstream = http.request(
      `${A}${req.url}`,
      { method: req.method, headers: req.headers },
      (answer) => {
        res.writeHead(answer.statusCode, answer.headers);
        if (stall?.test(decodeURIComponent(req.url))) {
          stalled += 1;
          res.write('part');
          answer.resume();
        } else answer.pipe(res);
      },
    );
    req.pipe(upstream);
  });
  proxy.listen(0, '127.0.0.1');
  await once(proxy, 'listening');

  process.env.NOTES_DIR = dirs.bNotes;
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const { getSongCache, initialScan } = require('../dist/plugins/melodiq/services/scanner.js');
  serverConfig.directories.push(dirs.bSongs);
  const app = await createGalaxyServer({ port: 3000, activePlugins: ['melodiq'] });
  await initialScan();

  t.after(async () => {
    proxy.closeAllConnections();
    proxy.close();
    const ended = once(child, 'exit');
    if (child.kill()) await ended;
    serverConfig.directories = serverConfig.directories.filter((d) => d !== dirs.bSongs);
    delete process.env.NOTES_DIR;
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  await waitFor(
    async () => (await fetch(`${A}/health`).catch(() => null))?.ok === true,
    'server A to start',
  );

  const master = {
    Authorization: `Bearer ${serverConfig.token}`,
    'Content-Type': 'application/json',
  };
  const b = async (url, body) => {
    const res = await app.request(`/api/share/pull/${url}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: master,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    assert.strictEqual(res.status, 200, url);
    return res.json();
  };
  const offers = async () => {
    let state;
    await waitFor(async () => !(state = await b('stems')).checking, 'the comparison');
    return state;
  };
  const pull = async (items) => {
    await b('start', { items });
    let status;
    await waitFor(async () => !(status = await b('status')).running, 'the pull');
    return status.items;
  };

  const open = await fetch(`${A}/api/share/open`, {
    method: 'POST',
    headers: { Authorization: 'Bearer a-master-token' },
  });
  const { code } = await open.json();
  await b('connect', { address: `127.0.0.1:${proxy.address().port}`, code });
  await waitFor(async () => (await b('manifest')).items.length === 5, 'A to scan');

  const byTitle = (title) => getSongCache().find((s) => s.title === title);
  const folder = (name) => path.join(dirs.bSongs, name);
  const snapshot = (name) =>
    Object.fromEntries(
      fs
        .readdirSync(folder(name))
        .filter((f) => !f.startsWith('.'))
        .sort()
        .map((f) => [f, fs.readFileSync(path.join(folder(name), f), 'utf-8')]),
    );
  const item = (title, stems) => ({ kind: 'song', id: byTitle(title).id, stems });
  const ids = { same: byTitle('Same').id, other: byTitle('Other').id };

  await t.test('offers the songs both have, apart by recording', async () => {
    const state = await offers();
    assert.deepStrictEqual(state.offers.map((o) => [o.title, o.recording]).sort(), [
      ['Other', 'different'],
      ['Same', 'same'],
    ]);
    assert.deepStrictEqual([state.total, state.checked, state.failed], [2, 2, 0]);
    assert.strictEqual(fs.existsSync(path.join(folder('Same'), 'Song_(Vocals).mp3')), false);
  });

  await t.test('a cancelled fetch leaves the song as it was', async () => {
    for (const [title, choice] of [
      ['Same', 'add'],
      ['Other', 'replace'],
    ]) {
      const before = snapshot(title);
      stall = /file\?name=Song_\(Instrumental\)/;
      const seen = stalled;
      await b('start', { items: [item(title, choice)] });
      await waitFor(() => stalled > seen, 'the download to stall');
      await b('cancel', {});
      let status;
      await waitFor(async () => !(status = await b('status')).running, 'the cancel');
      stall = null;
      assert.strictEqual(status.items[0].status, 'cancelled');
      assert.deepStrictEqual(snapshot(title), before);
      assert.strictEqual(byTitle(title).hasSeparation, false);
    }
  });

  await t.test('leaves another recording alone unless asked', async () => {
    const before = snapshot('Other');
    const [state] = await pull([item('Other', 'add')]);
    assert.deepStrictEqual([state.status, state.differs], ['differs', ['Song.mp3']]);
    assert.deepStrictEqual(snapshot('Other'), before);
    // a plain pull of the item does not replace anything either
    await pull([item('Other')]);
    assert.strictEqual(snapshot('Other')['Song.txt'], before['Song.txt']);
    assert.strictEqual(snapshot('Other')['Song.mp3'], 'my cut');
    fs.rmSync(path.join(folder('Other'), 'cover.jpg'));
  });

  await t.test('adds the stems to the same recording, and nothing else', async () => {
    const [state] = await pull([item('Same', 'add')]);
    assert.deepStrictEqual([state.status, state.error], ['done', null]);
    const now = snapshot('Same');
    assert.strictEqual(now['Song_(Vocals).mp3'], 'Same vocals');
    assert.strictEqual(now['Song_(Instrumental).mp3'], 'Same instrumental');
    assert.strictEqual(now['cover.jpg'], undefined);
    assert.match(now['Song.txt'], /#GAP:100/, 'our timing stays');
    const song = byTitle('Same');
    assert.strictEqual(song.id, ids.same);
    assert.strictEqual(song.hasSeparation, true);
    assert.strictEqual(song.originalAudio, path.join(folder('Same'), 'Song.mp3'));
  });

  await t.test('takes their version on request and keeps the id', async () => {
    const [state] = await pull([item('Other', 'replace')]);
    assert.deepStrictEqual([state.status, state.error], ['done', null]);
    const song = byTitle('Other');
    assert.strictEqual(song.id, ids.other);
    assert.strictEqual(song.hasSeparation, true);
    assert.strictEqual(fs.readFileSync(song.originalAudio, 'utf-8'), 'their cut');
    assert.strictEqual(fs.readFileSync(song.vocalsAudio, 'utf-8'), 'Other vocals');
    assert.strictEqual(fs.existsSync(path.join(folder('Other'), 'Song.mp3')), false);
    assert.match(snapshot('Other')['Song.txt'], /#GAP:500/, 'their timing fits their recording');
    assert.strictEqual(song.recordings.length, 0);
  });

  await t.test('has nothing left to offer', async () => {
    assert.deepStrictEqual((await offers()).offers, []);
    await b('disconnect', {});
    assert.strictEqual(
      (await app.request('/api/share/pull/stems', { headers: master })).status,
      400,
    );
  });
});
