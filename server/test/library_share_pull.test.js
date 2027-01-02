const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');

const {
  parseItemDetail,
  parseManifest,
  partPath,
  targetFolderName,
} = require('../dist/plugins/share/pullPlan.js');

const HASH = 'a'.repeat(64);

test('pull plan: names and answers of the other server are checked', async (t) => {
  await t.test('file names must stay inside the item folder', () => {
    const item = { kind: 'song', id: 'a', title: 'T', creator: null, folder: 'F', bytes: 3 };
    const names = (list) =>
      parseItemDetail({ ...item, files: list.map((name) => ({ name, size: 1, sha256: HASH })) });
    assert.strictEqual(names(['Song.mp3', 'stems/vocals.mp3', 'assets/a b/ä.png']).files.length, 3);
    for (const name of [
      '',
      '../x',
      'a/../b',
      '/etc/passwd',
      'a//b',
      'a\\b',
      '.hidden',
      'a/.part',
      'C:evil',
      'con',
      'a/',
      'x'.repeat(401),
      5,
      null,
    ]) {
      assert.strictEqual(typeof names([name]), 'string', String(name));
    }
  });

  await t.test('targetFolderName', () => {
    assert.strictEqual(
      targetFolderName({ folder: 'Band - Song', title: 'x', creator: 'y' }),
      'Band - Song',
    );
    assert.strictEqual(
      targetFolderName({ folder: '', title: 'Song', creator: 'Band' }),
      'Band - Song',
    );
    assert.strictEqual(targetFolderName({ folder: '../..', title: 'T', creator: null }), 'T');
    assert.strictEqual(targetFolderName({ folder: 'a/b', title: 'T', creator: null }), 'ab');
    assert.strictEqual(targetFolderName({ folder: '', title: '', creator: null }), 'Shared item');
  });

  await t.test('parseManifest drops malformed items', () => {
    const ok = { kind: 'song', id: 'a', title: 'T', creator: 'C', folder: 'F', files: 1, bytes: 2 };
    assert.deepStrictEqual(
      parseManifest({
        items: [ok, { ...ok, kind: 'notes' }, { ...ok, bytes: -1 }, null, { ...ok, id: 7 }],
      }),
      [ok],
    );
    assert.deepStrictEqual(parseManifest(null), []);
    assert.deepStrictEqual(parseManifest({ items: 'x' }), []);
  });

  await t.test('parseItemDetail refuses unsafe, repeated or unhashed files', () => {
    const item = { kind: 'song', id: 'a', title: 'T', creator: null, folder: 'F', bytes: 3 };
    const file = { name: 'a.mp3', size: 3, mtimeMs: 1, sha256: HASH };
    const good = parseItemDetail({ ...item, hash: HASH, files: [file] });
    assert.deepStrictEqual(good.files, [file]);
    for (const files of [
      [],
      [{ ...file, name: '../a.mp3' }],
      [{ ...file, name: '/abs/a.mp3' }],
      [file, { ...file, name: 'A.MP3' }],
      [{ ...file, sha256: 'xyz' }],
      [{ ...file, size: -1 }],
      'nope',
    ]) {
      assert.strictEqual(
        typeof parseItemDetail({ ...item, files }),
        'string',
        JSON.stringify(files),
      );
    }
    assert.strictEqual(typeof parseItemDetail(null), 'string');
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
test('Library share pull between two server processes on localhost', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'share-pull-'));
  const dirs = Object.fromEntries(
    ['aSongs', 'aGames', 'aNotes', 'aConfig', 'bSongs', 'bGames', 'bNotes'].map((name) => {
      fs.mkdirSync(path.join(tmp, name));
      return [name, path.join(tmp, name)];
    }),
  );
  const audio = crypto.randomBytes(300_000);
  const txt = '#TITLE:Song\n#ARTIST:Band\n#MP3:Song.mp3\n#BPM:120\n: 0 4 60 La\nE\n';
  const aSong = path.join(dirs.aSongs, 'Band - Song');
  fs.mkdirSync(path.join(aSong, 'stems'), { recursive: true });
  fs.writeFileSync(path.join(aSong, 'Song.txt'), txt);
  fs.writeFileSync(path.join(aSong, 'Song.mp3'), audio);
  fs.writeFileSync(path.join(aSong, 'stems', 'vocals.mp3'), 'vox');
  fs.writeFileSync(path.join(aSong, 'empty.webm'), '');
  fs.mkdirSync(path.join(dirs.aGames, 'Own Game', 'assets'), { recursive: true });
  const game = JSON.stringify({ name: 'Own Game', widgets: { a: { type: 'card' } } });
  fs.writeFileSync(path.join(dirs.aGames, 'Own Game', 'game.json'), game);
  fs.writeFileSync(path.join(dirs.aGames, 'Own Game', 'assets', 'board.png'), 'png-bytes');
  fs.writeFileSync(path.join(dirs.aConfig, 'config.json'), '{}');

  const port = await freePort();
  const A = `http://127.0.0.1:${port}`;
  const aMaster = { Authorization: 'Bearer a-master-token' };
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'dist', 'index.js')], {
    env: {
      PATH: process.env.PATH,
      CONFIG_PATH: path.join(dirs.aConfig, 'config.json'),
      TOKEN: 'a-master-token',
      PORT: String(port),
      MUSIC_DIR: dirs.aSongs,
      TABLETOP_DIR: dirs.aGames,
      NOTES_DIR: dirs.aNotes,
      DRAWPOT_DIR: path.join(dirs.aConfig, 'drawpots'),
      PLUGINS: 'melodiq,tabletop',
      NO_BROWSER: 'true',
    },
    stdio: 'ignore',
  });

  process.env.NOTES_DIR = dirs.bNotes;
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const { getSongCache, initialScan } = require('../dist/plugins/melodiq/services/scanner.js');
  const { getGameCache } = require('../dist/plugins/tabletop/services/scanner.js');
  serverConfig.tabletopDirectories = [dirs.bGames];
  serverConfig.directories.push(dirs.bSongs);
  const app = await createGalaxyServer({ port: 3000, activePlugins: ['melodiq', 'tabletop'] });
  await initialScan();

  t.after(async () => {
    // the server still saves its jobs into the folder while it stops (#1529)
    const ended = once(child, 'exit');
    if (child.kill()) await ended;
    serverConfig.directories = serverConfig.directories.filter((d) => d !== dirs.bSongs);
    serverConfig.tabletopDirectories = [];
    delete process.env.NOTES_DIR;
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  await waitFor(
    async () => (await fetch(`${A}/health`).catch(() => null))?.ok === true,
    'server A to start',
  );
  // A's library scans run after start-up
  const aShare = async () => {
    const { code } = await (
      await fetch(`${A}/api/share/open`, { method: 'POST', headers: aMaster })
    ).json();
    return code;
  };

  const master = {
    Authorization: `Bearer ${serverConfig.token}`,
    'Content-Type': 'application/json',
  };
  const b = (url, body) =>
    app.request(`/api/share/pull/${url}`, {
      method: body === undefined ? 'GET' : 'POST',
      headers: master,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  const connect = async () => {
    const res = await b('connect', { address: `127.0.0.1:${port}`, code: await aShare() });
    assert.strictEqual(res.status, 200);
    return res.json();
  };
  const pull = async (items) => {
    const started = await b('start', { items });
    assert.strictEqual(started.status, 200);
    let status;
    await waitFor(async () => !(status = await (await b('status')).json()).running, 'the pull');
    return status.items;
  };
  const bSong = path.join(dirs.bSongs, 'Band - Song');
  const bGame = path.join(dirs.bGames, 'saved', 'Own Game');

  await t.test('pull routes are for the owner only', async () => {
    const guest = serverConfig.createApiKey('Guest', false, false);
    serverConfig.directories.push(dirs.bSongs);
    for (const [url, method] of [
      ['connect', 'POST'],
      ['manifest', 'GET'],
      ['start', 'POST'],
      ['status', 'GET'],
      ['cancel', 'POST'],
      ['disconnect', 'POST'],
    ]) {
      const anon = await app.request(`/api/share/pull/${url}`, { method });
      assert.strictEqual(anon.status, 401, url);
      const asGuest = await app.request(`/api/share/pull/${url}`, {
        method,
        headers: { Authorization: `Bearer ${guest.token}` },
      });
      assert.strictEqual(asGuest.status, 403, url);
    }
  });

  await t.test('connect needs a LAN address and the right code', async () => {
    const outside = await b('connect', { address: '8.8.8.8:3000', code: 'x' });
    assert.strictEqual(outside.status, 400);
    const refusedOutside = await outside.json();
    assert.match(refusedOutside.error, /local network/);
    assert.strictEqual(refusedOutside.code, 'other_unreachable');
    // nothing listens there
    const silent = await b('connect', { address: '127.0.0.1:1', code: 'x' });
    assert.strictEqual((await silent.json()).code, 'other_unreachable');
    assert.strictEqual(
      (await b('connect', { address: 'http://user:pw@127.0.0.1', code: 'x' })).status,
      400,
    );
    assert.strictEqual((await b('connect', { address: '', code: '' })).status, 400);
    await aShare();
    const wrong = await b('connect', { address: `127.0.0.1:${port}`, code: 'wrong' });
    assert.strictEqual(wrong.status, 400);
    assert.strictEqual((await wrong.json()).code, 'share_refused');
    assert.strictEqual((await b('manifest')).status, 400);
    assert.strictEqual((await b('start', { items: [] })).status, 400);
    assert.strictEqual((await (await b('status')).json()).connected, false);
  });

  let song;
  let own;
  await t.test('lists the other library and copies chosen items with matching hashes', async () => {
    const status = await connect();
    assert.strictEqual(status.connected, true);
    assert.strictEqual(status.source.url, A);
    await waitFor(async () => (await (await b('manifest')).json()).items.length === 2, 'A to scan');
    const { items } = await (await b('manifest')).json();
    song = items.find((i) => i.kind === 'song');
    own = items.find((i) => i.kind === 'tabletop');
    assert.strictEqual(song.title, 'Song');
    assert.strictEqual(song.folderExists, false);
    assert.strictEqual(own.title, 'Own Game');

    const done = await pull([song, own, { kind: 'song', id: 'not-shared' }]);
    assert.deepStrictEqual(
      done.map((i) => [i.title, i.status, i.error, i.bytesDone === i.bytesTotal]),
      [
        ['Song', 'done', null, true],
        ['Own Game', 'done', null, true],
      ],
    );
    assert.ok(fs.readFileSync(path.join(bSong, 'Song.mp3')).equals(audio));
    assert.strictEqual(fs.readFileSync(path.join(bSong, 'Song.txt'), 'utf-8'), txt);
    assert.strictEqual(fs.readFileSync(path.join(bSong, 'stems', 'vocals.mp3'), 'utf-8'), 'vox');
    assert.strictEqual(fs.statSync(path.join(bSong, 'empty.webm')).size, 0);
    assert.strictEqual(fs.readFileSync(path.join(bGame, 'game.json'), 'utf-8'), game);
    assert.strictEqual(
      fs.readFileSync(path.join(bGame, 'assets', 'board.png'), 'utf-8'),
      'png-bytes',
    );
    assert.deepStrictEqual(
      fs.readdirSync(bSong).filter((f) => f.startsWith('.')),
      [],
      'no partial files left',
    );
    // both are in B's library at once, without a rescan
    assert.ok(getSongCache().some((s) => s.title === 'Song' && s.folder === bSong));
    assert.ok(getGameCache().some((g) => g.name === 'Own Game'));
    const again = (await (await b('manifest')).json()).items;
    assert.ok(again.every((i) => i.folderExists));
  });

  await t.test('skips what is already here', async () => {
    const before = fs.statSync(path.join(bSong, 'Song.mp3')).mtimeMs;
    const done = await pull([song, own]);
    assert.deepStrictEqual(
      done.map((i) => i.status),
      ['present', 'present'],
    );
    assert.strictEqual(fs.statSync(path.join(bSong, 'Song.mp3')).mtimeMs, before);
  });

  await t.test('continues a partial file and repairs a damaged one', async () => {
    const target = path.join(bSong, 'Song.mp3');
    fs.rmSync(target);
    fs.writeFileSync(partPath(target), audio.subarray(0, 123_456));
    assert.strictEqual((await pull([song]))[0].status, 'done');
    assert.ok(fs.readFileSync(target).equals(audio));

    fs.rmSync(target);
    fs.writeFileSync(partPath(target), crypto.randomBytes(200_000));
    assert.strictEqual((await pull([song]))[0].status, 'done');
    assert.ok(fs.readFileSync(target).equals(audio));

    // a partial file that is larger than the real one, and one that is already complete
    fs.rmSync(target);
    fs.writeFileSync(partPath(target), crypto.randomBytes(400_000));
    assert.strictEqual((await pull([song]))[0].status, 'done');
    fs.rmSync(target);
    fs.writeFileSync(partPath(target), audio);
    assert.strictEqual((await pull([song]))[0].status, 'done');
    assert.ok(fs.readFileSync(target).equals(audio));
    assert.strictEqual(fs.existsSync(partPath(target)), false);
  });

  await t.test('never overwrites a file with other content', async () => {
    fs.writeFileSync(path.join(bSong, 'Song.txt'), 'my own edit');
    const [state] = await pull([song]);
    assert.deepStrictEqual(
      [state.status, state.error, state.differs],
      ['differs', null, ['Song.txt']],
    );
    assert.strictEqual(fs.readFileSync(path.join(bSong, 'Song.txt'), 'utf-8'), 'my own edit');
    fs.writeFileSync(path.join(bSong, 'Song.txt'), txt);
  });

  await t.test('adds the stems the other side has to a song that is already here', async () => {
    // A separated the song meanwhile: new stems, stem headers and synced notes in the .txt
    const vocals = 'Song_(Vocals).mp3';
    const instrumental = 'Song_(Instrumental).mp3';
    fs.writeFileSync(path.join(aSong, vocals), 'the vocals');
    fs.writeFileSync(path.join(aSong, instrumental), 'the instrumental');
    const synced = txt
      .replace('#MP3:Song.mp3', `#MP3:${instrumental}\n#ORIGINAL:Song.mp3`)
      .replace('#BPM:120', `#BPM:120\n#VOCALS:${vocals}\n#INSTRUMENTAL:${instrumental}`)
      .replace(': 0 4 60 La', ': 2 4 60 La');
    fs.writeFileSync(path.join(aSong, 'Song.txt'), synced);
    // new songs would go elsewhere now: the song is found by its id, not by the folder name
    const downloads = path.join(dirs.bSongs, 'downloads');
    fs.mkdirSync(downloads);
    // saving a setting rebuilds the config and drops the folder the test added
    const setDownloadDir = (dir) => {
      serverConfig.downloadDir = dir;
      serverConfig.directories.push(dirs.bSongs);
    };
    setDownloadDir(downloads);

    try {
      // a failed copy (here: B's cover cannot be written) leaves the song as it was
      const blocked = path.join(aSong, 'zz', 'cover.jpg');
      fs.mkdirSync(path.dirname(blocked));
      fs.writeFileSync(blocked, 'cover');
      fs.writeFileSync(path.join(bSong, 'zz'), 'a file where a folder is needed');
      assert.strictEqual((await pull([song]))[0].status, 'error');
      assert.strictEqual(fs.existsSync(path.join(bSong, vocals)), false);
      assert.strictEqual(fs.existsSync(path.join(bSong, instrumental)), false);
      assert.strictEqual(fs.readFileSync(path.join(bSong, 'Song.txt'), 'utf-8'), txt);
      fs.rmSync(path.join(bSong, 'zz'));

      const [state] = await pull([song]);
      assert.deepStrictEqual([state.status, state.error], ['done', null]);
      assert.deepStrictEqual(state.differs, ['Song.txt']);
      assert.strictEqual(fs.readFileSync(path.join(bSong, vocals), 'utf-8'), 'the vocals');
      const patched = fs.readFileSync(path.join(bSong, 'Song.txt'), 'utf-8');
      assert.match(patched, new RegExp(`#VOCALS:Song_\\(Vocals\\)\\.mp3`));
      assert.match(patched, /: 0 4 60 La/, 'the own notes stay');
      const local = getSongCache().find((s) => s.id === song.id);
      assert.strictEqual(local.folder, bSong);
      assert.strictEqual(local.vocalsAudio, path.join(bSong, vocals));
      assert.strictEqual(local.instrumentalAudio, path.join(bSong, instrumental));
      assert.strictEqual(local.originalAudio, path.join(bSong, 'Song.mp3'));
      assert.deepStrictEqual(fs.readdirSync(downloads), []);

      const [again] = await pull([song]);
      assert.deepStrictEqual([again.status, again.differs], ['differs', ['Song.txt']]);
    } finally {
      setDownloadDir('');
    }
  });

  await t.test('leaves out stems that belong to another recording', async () => {
    fs.rmSync(path.join(bSong, 'Song_(Vocals).mp3'));
    fs.rmSync(path.join(bSong, 'Song_(Instrumental).mp3'));
    const own = txt.replace(': 0 4 60 La', ': 1 4 60 Own');
    fs.writeFileSync(path.join(bSong, 'Song.txt'), own);
    fs.writeFileSync(path.join(bSong, 'Song.mp3'), 'another cut');
    fs.rmSync(path.join(bSong, 'zz'), { recursive: true });

    const [state] = await pull([song]);
    assert.strictEqual(state.status, 'done', 'the cover is still added');
    assert.deepStrictEqual([...state.differs].sort(), [
      'Song.mp3',
      'Song.txt',
      'Song_(Instrumental).mp3',
      'Song_(Vocals).mp3',
    ]);
    assert.strictEqual(fs.existsSync(path.join(bSong, 'Song_(Vocals).mp3')), false);
    assert.strictEqual(fs.readFileSync(path.join(bSong, 'Song.txt'), 'utf-8'), own);
    fs.writeFileSync(path.join(bSong, 'Song.txt'), txt);
    fs.writeFileSync(path.join(bSong, 'Song.mp3'), audio);
  });

  await t.test('does not link stems that are here when the recording is another cut', async () => {
    // B replaced its recording: old stems stayed in the folder, the empty headers say "none"
    const own = txt.replace('#BPM:120', '#BPM:120\n#VOCALS:\n#INSTRUMENTAL:');
    fs.writeFileSync(path.join(bSong, 'Song.txt'), own);
    fs.writeFileSync(path.join(bSong, 'Song.mp3'), 'another cut');
    for (const stem of ['Song_(Vocals).mp3', 'Song_(Instrumental).mp3']) {
      fs.copyFileSync(path.join(aSong, stem), path.join(bSong, stem));
    }
    const [state] = await pull([song]);
    assert.strictEqual(state.status, 'differs');
    assert.strictEqual(fs.readFileSync(path.join(bSong, 'Song.txt'), 'utf-8'), own);
    fs.writeFileSync(path.join(bSong, 'Song.txt'), txt);
    fs.writeFileSync(path.join(bSong, 'Song.mp3'), audio);
  });

  await t.test('never completes another song that only shares the former id', async () => {
    const other = path.join(dirs.bSongs, 'Band - Songs of old');
    fs.mkdirSync(other);
    const former = { id: 'other', legacyId: song.id, title: 'Songs of old', artist: 'Band' };
    const cache = getSongCache();
    const at = cache.findIndex((s) => s.id === song.id);
    const [local] = cache.splice(at, 1, { ...cache[at], ...former, folder: other, txtPath: '' });
    try {
      await pull([song]);
      assert.deepStrictEqual(fs.readdirSync(other), []);
    } finally {
      const now = getSongCache();
      now.splice(0, now.length, ...now.filter((s) => s.id !== 'other' && s.id !== song.id), local);
      fs.rmSync(other, { recursive: true });
    }
  });

  await t.test('leaves out a song.json that would change the id of the song here', async () => {
    const meta = path.join(aSong, 'song.json');
    fs.writeFileSync(meta, JSON.stringify({ version: 1, id: 'id-of-the-other-side' }));
    const [state] = await pull([song]);
    assert.deepStrictEqual([state.status, state.differs], ['differs', ['Song.txt', 'song.json']]);
    assert.strictEqual(fs.existsSync(path.join(bSong, 'song.json')), false);

    fs.writeFileSync(meta, JSON.stringify({ version: 1, id: song.id, labels: { a: 'b' } }));
    assert.strictEqual((await pull([song]))[0].status, 'done');
    assert.ok(fs.existsSync(path.join(bSong, 'song.json')));
    assert.ok(getSongCache().some((s) => s.id === song.id && s.folder === bSong));
  });

  await t.test('adds no .txt that would play a file that is another one here', async () => {
    fs.renameSync(path.join(bSong, 'Song.txt'), path.join(bSong, 'old.txt'));
    fs.writeFileSync(path.join(bSong, 'Song.mp3'), 'another cut');
    const [state] = await pull([song]);
    assert.deepStrictEqual([...state.differs].sort(), ['Song.mp3', 'Song.txt']);
    assert.strictEqual(fs.existsSync(path.join(bSong, 'Song.txt')), false);
    fs.renameSync(path.join(bSong, 'old.txt'), path.join(bSong, 'Song.txt'));
    fs.writeFileSync(path.join(bSong, 'Song.mp3'), audio);
  });

  await t.test(
    'keeps the umlauts of a .txt that is not UTF-8 when it adds the stems (#2604)',
    async () => {
      const latin1 = Buffer.from(txt.replace(' La', ' Lä'), 'latin1');
      fs.writeFileSync(path.join(bSong, 'Song.txt'), latin1);
      fs.rmSync(path.join(bSong, 'Song_(Vocals).mp3'));
      const [state] = await pull([song]);
      assert.deepStrictEqual([state.status, state.differs], ['done', ['Song.txt']]);
      const merged = fs.readFileSync(path.join(bSong, 'Song.txt'), 'utf-8');
      assert.match(merged, / Lä$/m);
      assert.match(merged, /^#VOCALS:Song_\(Vocals\)\.mp3$/m);
      const local = getSongCache().find((s) => s.folder === bSong);
      assert.strictEqual(local.vocalsAudio, path.join(bSong, 'Song_(Vocals).mp3'));
      fs.writeFileSync(path.join(bSong, 'Song.txt'), txt);
    },
  );

  await t.test('adds stems to a loose song in the library folder', async () => {
    const { planMerge } = require('../dist/plugins/share/pullMerge.js');
    const loose = path.join(dirs.bSongs, 'Loose.txt');
    const otherTxt = path.join(dirs.bSongs, 'Neighbour.txt');
    fs.writeFileSync(loose, txt.replace('Song.mp3', 'Loose.mp3'));
    fs.writeFileSync(path.join(dirs.bSongs, 'Loose.mp3'), 'loose');
    fs.writeFileSync(otherTxt, txt.replace('Song.mp3', 'Neighbour.mp3'));
    fs.writeFileSync(path.join(dirs.bSongs, 'Neighbour.mp3'), 'neighbour');
    const file = (name, content) => ({
      name,
      size: content.length,
      mtimeMs: 0,
      sha256: crypto.createHash('sha256').update(content).digest('hex'),
    });
    const files = [
      file('Loose.txt', 'x'),
      file('Loose.mp3', 'loose'),
      file('Loose_(Vocals).mp3', 'v'),
    ];
    const plan = await planMerge(dirs.bSongs, files, true);
    assert.deepStrictEqual(
      plan.missing.map((f) => f.name),
      ['Loose_(Vocals).mp3'],
    );
    for (const name of ['Loose.txt', 'Loose.mp3', 'Neighbour.txt', 'Neighbour.mp3']) {
      fs.rmSync(path.join(dirs.bSongs, name));
    }
  });

  await t.test('adds no images to a tabletop game with another definition', async () => {
    fs.writeFileSync(path.join(bGame, 'game.json'), '{"name":"Mine","widgets":{}}');
    fs.rmSync(path.join(bGame, 'assets', 'board.png'));
    const [state] = await pull([own]);
    assert.deepStrictEqual([state.status, state.differs], ['differs', ['game.json']]);
    assert.strictEqual(fs.existsSync(path.join(bGame, 'assets', 'board.png')), false);
    fs.writeFileSync(path.join(bGame, 'game.json'), game);
  });

  await t.test('ends with the share', async () => {
    await fetch(`${A}/api/share/close`, { method: 'POST', headers: aMaster });
    const res = await b('manifest');
    assert.strictEqual(res.status, 400);
    assert.match((await res.json()).error, /share has ended/);
    fs.rmSync(path.join(bSong, 'Song.mp3'));
    const [state] = await pull([song]);
    assert.strictEqual(state.status, 'error');
    assert.strictEqual((await (await b('disconnect', {})).json()).connected, false);
  });
});
