const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');

const { freePort, pairHosts } = require('../test-support/paired-hosts.cjs');
const { aiSyncedOn, markAiSynced } = require('../dist/plugins/melodiq/services/aiSync.js');
const { lyricsKey, lyricsOf, parseLyrics, takeLyrics } = require('../dist/plugins/share/lyrics.js');
const { alignSongTxt } = require('../dist/plugins/melodiq/services/lyricsAlignment.js');
const { lyricsCandidates } = require('../dist/plugins/share/lyricsPull.js');

const lines = (...list) => `${list.join('\n')}\n`;

test('lyrics: what is compared and what is taken', async (t) => {
  const ours = lines(
    '#TITLE:Song',
    '#ARTIST:Band',
    '#MP3:Song_(Instrumental).mp3',
    '#ORIGINAL:Song.mp3',
    '#VOCALS:Song_(Vocals).mp3',
    '#INSTRUMENTAL:Song_(Instrumental).mp3',
    '#VIDEOGAP:2',
    '#MEDLEYSTARTBEAT:4',
    '#BPM:120',
    '#GAP:100',
    ': 0 4 60 Old',
    'E',
  );
  const theirs = lines(
    '#TITLE:SONG',
    '#MP3:theirs.mp3',
    '#COVER:theirs.jpg',
    '#BPM:300',
    '#GAP:0',
    '#AISYNC:2027-01-01T10:00:00.000Z Living room PC',
    ': 2 4 60 New',
    'E',
  );

  await t.test('the AI sync header says which host made the timings', () => {
    assert.strictEqual(aiSyncedOn(theirs), 'Living room PC');
    assert.strictEqual(aiSyncedOn(ours), undefined);
    const marked = markAiSynced(theirs, ' a\nb ', new Date(0));
    assert.strictEqual(aiSyncedOn(marked), 'a b');
    assert.strictEqual(marked.match(/#AISYNC/g).length, 1);
    assert.strictEqual(aiSyncedOn('#AISYNC:yesterday\n'), undefined);
  });

  await t.test('an AI sync records this host; one that changes nothing does not', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'share-align-'));
    const file = path.join(dir, 'Song.txt');
    const audio = path.join(dir, 'Song.mp3');
    fs.writeFileSync(file, lines('#MP3:Song.mp3', '#BPM:120', ': 0 4 60 La', 'E'));
    fs.writeFileSync(audio, 'audio');
    await alignSongTxt(file, audio, async () => {});
    assert.strictEqual(aiSyncedOn(fs.readFileSync(file, 'utf-8')), undefined);
    await alignSongTxt(file, audio, async (copy) => {
      fs.writeFileSync(copy, fs.readFileSync(copy, 'utf-8').replace(': 0', ': 2'));
    });
    assert.strictEqual(aiSyncedOn(fs.readFileSync(file, 'utf-8')), os.hostname().slice(0, 60));
    fs.rmSync(dir, { recursive: true, force: true });
  });

  await t.test('only notes and their timing make lyrics differ', () => {
    const stems = ours.replace('#VOCALS:Song_(Vocals).mp3\n', '');
    assert.strictEqual(lyricsKey(stems), lyricsKey(ours));
    assert.strictEqual(
      lyricsKey(`\uFEFF${ours.replace(/\n/g, '\r\n')}#COVER:x.jpg`),
      lyricsKey(ours),
    );
    assert.strictEqual(lyricsKey(markAiSynced(ours, 'PC')), lyricsKey(ours));
    assert.notStrictEqual(lyricsKey(ours.replace('#GAP:100', '#GAP:200')), lyricsKey(ours));
    assert.notStrictEqual(lyricsKey(ours.replace('Old', 'Older')), lyricsKey(ours));
    assert.strictEqual(lyricsOf('#TITLE:x\nE\n', 1), undefined);
    assert.deepStrictEqual(lyricsOf(theirs, 5), {
      key: lyricsKey(theirs),
      changedAt: 5,
      aiSync: 'Living room PC',
    });
    assert.strictEqual(parseLyrics({ key: 'short' }), undefined);
    assert.deepStrictEqual(parseLyrics({ key: 'a'.repeat(64), changedAt: -1, aiSync: 7 }), {
      key: 'a'.repeat(64),
      changedAt: 0,
    });
  });

  await t.test('taking keeps our headers about files and the title', () => {
    const taken = takeLyrics(theirs, ours);
    const has = taken.split('\n');
    for (const line of ours.split('\n').filter((l) => /^#(?!BPM|GAP|MEDLEY)/.test(l))) {
      assert.ok(has.includes(line), line);
    }
    for (const line of ['#BPM:300', '#GAP:0', ': 2 4 60 New']) assert.ok(has.includes(line), line);
    assert.doesNotMatch(taken, /theirs|Old|MEDLEY/);
    assert.strictEqual(aiSyncedOn(taken), 'Living room PC');
    assert.strictEqual(lyricsKey(taken), lyricsKey(theirs));
    const crlf = takeLyrics(theirs, ours.replace(/\n/g, '\r\n'));
    assert.strictEqual(crlf.split('\r\n').length, crlf.split('\n').length);
  });

  await t.test('the name of a third singer comes with the lyrics (#2686)', () => {
    for (const name of ['#P3:Cleo', '#DUETSINGERP3:Cleo']) {
      const trio = theirs.replace('#BPM', `${name}\n#BPM`);
      assert.notStrictEqual(lyricsKey(trio), lyricsKey(theirs));
      const taken = takeLyrics(trio, ours);
      assert.ok(taken.split('\n').includes(name));
      assert.strictEqual(lyricsKey(taken), lyricsKey(trio));
      assert.ok(!takeLyrics(theirs, taken).includes('Cleo'));
    }
    // hosts of different versions compare keys: one without these headers must not change
    assert.strictEqual(
      lyricsKey(ours),
      'd1f1a52c2e32ac3d567ad548bb2c87f1073167f48f5dc929bd0ac516a13776b8',
    );
  });

  await t.test('candidates are songs both have by id with other lyrics', () => {
    const song = (id, txtContent) => ({ id, karaoke: true, txtPath: `/s/${id}.txt`, txtContent });
    const item = (id, txt) => ({ kind: 'song', id, lyrics: lyricsOf(txt, 1) });
    const found = lyricsCandidates(
      [song('a', ours), song('b', theirs), song('c', ours)],
      [item('a', theirs), item('b', theirs), { kind: 'song', id: 'c' }, item('d', theirs)],
    );
    assert.deepStrictEqual(
      found.map((c) => c.song.id),
      ['a'],
    );
  });
});

const waitFor = async (check, what, timeoutMs = 20000) => {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`Timed out waiting for ${what}`);
};

// A, which shares, is a second process with its own config and library; B, which takes, is this one.
test('Taking lyrics between two server processes', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'share-lyrics-'));
  const dirs = Object.fromEntries(
    ['aSongs', 'aNotes', 'aConfig', 'bSongs', 'bState'].map((name) => {
      fs.mkdirSync(path.join(tmp, name));
      return [name, path.join(tmp, name)];
    }),
  );
  fs.writeFileSync(path.join(dirs.aConfig, 'config.json'), '{}');

  const txt = (title, ...rest) => lines(`#TITLE:${title}`, '#ARTIST:Band', '#BPM:120', ...rest);
  const write = (root, folder, content) => {
    fs.mkdirSync(path.join(root, folder), { recursive: true });
    for (const [name, data] of Object.entries(content)) {
      fs.writeFileSync(path.join(root, folder, name), data);
    }
  };
  const synced = (title, ...more) =>
    markAiSynced(txt(title, '#MP3:Song.mp3', ...more, '#GAP:0', ': 8 4 60 Synced', 'E'), 'Big PC');
  const plain = (title, ...more) =>
    txt(title, '#MP3:Song.mp3', ...more, '#GAP:100', ': 0 4 60 Plain', 'E');
  const song = (text, recording = 'recording') => ({ 'Song.txt': text, 'Song.mp3': recording });

  write(dirs.aSongs, 'Synced', song(synced('Synced')));
  write(dirs.bSongs, 'Synced', {
    ...song(
      plain('Synced', '#VOCALS:v.mp3', '#INSTRUMENTAL:i.mp3', '#VIDEOGAP:3').replace(
        '#MP3:Song.mp3',
        '#MP3:i.mp3\n#ORIGINAL:Song.mp3',
      ),
    ),
    'v.mp3': 'vocals',
    'i.mp3': 'instrumental',
  });
  // same recording, other lyrics, but nobody AI-synced them
  write(dirs.aSongs, 'Edited', song(plain('Edited').replace('Plain', 'Edited there')));
  write(dirs.bSongs, 'Edited', song(plain('Edited')));
  write(dirs.aSongs, 'Cut', song(synced('Cut'), 'their cut'));
  write(dirs.bSongs, 'Cut', song(plain('Cut'), 'my cut'));
  // only a header differs
  write(dirs.aSongs, 'Header', song(plain('Header', '#COVER:c.jpg')));
  write(dirs.bSongs, 'Header', song(plain('Header')));
  write(dirs.aSongs, 'Reaching', song(synced('Reaching', '#VIDEO:../../secret.mp4')));
  write(dirs.bSongs, 'Reaching', song(plain('Reaching')));

  const port = await freePort();
  const linkPort = await freePort();
  const A = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'dist', 'index.js')], {
    env: {
      PATH: process.env.PATH,
      CONFIG_PATH: path.join(dirs.aConfig, 'config.json'),
      TOKEN: 'a-master-token',
      PORT: String(port),
      HOST_LINK_PORT: String(linkPort),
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
          res.write('#');
          answer.resume();
        } else answer.pipe(res);
      },
    );
    req.pipe(upstream);
  });
  proxy.listen(0, '127.0.0.1');
  await once(proxy, 'listening');

  const { serverConfig } = require('../dist/config.js');
  const scanner = require('../dist/plugins/melodiq/services/scanner.js');
  const { HostStore } = require('../dist/plugins/share/hosts.js');
  const { PullManager } = require('../dist/plugins/share/pullManager.js');
  const { registerShareKind } = require('../dist/plugins/share/kinds.js');
  const { songShare } = require('../dist/plugins/melodiq/shareSongs.js');
  // this process copies without a server of its own, so no plugin has done it
  registerShareKind(songShare);
  serverConfig.directories.push(dirs.bSongs);
  await scanner.initialScan();

  t.after(async () => {
    proxy.closeAllConnections();
    proxy.close();
    const ended = once(child, 'exit');
    if (child.kill()) await ended;
    serverConfig.directories.splice(serverConfig.directories.indexOf(dirs.bSongs), 1);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  const owner = async (url, method = 'GET', body) => {
    const res = await fetch(`${A}${url}`, {
      method,
      headers: { Authorization: 'Bearer a-master-token', 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    return res.json();
  };
  await waitFor(
    async () => (await fetch(`${A}/health`).catch(() => null))?.ok === true,
    'server A to start',
  );

  const folder = (name) => path.join(dirs.bSongs, name);
  const read = (name) => fs.readFileSync(path.join(folder(name), 'Song.txt'), 'utf-8');
  const backups = (name) => fs.readdirSync(folder(name)).filter((f) => f.endsWith('.bak'));
  const byTitle = (title) => scanner.getSongCache().find((s) => s.title === title);
  const ITEMS = ['Synced', 'Edited', 'Cut', 'Header', 'Reaching'];
  const originals = Object.fromEntries(ITEMS.map((name) => [name, read(name)]));

  const offers = async (manager) => {
    let state;
    await waitFor(() => !(state = manager.lyricsOffers()).checking, 'the comparison');
    return state;
  };
  const pull = async (manager, items) => {
    await manager.start(items);
    await waitFor(() => !manager.status().running, 'the pull');
    return manager.status().items;
  };
  const take = (title) => ({ kind: 'song', id: byTitle(title).id, lyrics: true });

  const manager = new PullManager(new HostStore(() => dirs.bState));
  const connectOnce = async () => {
    const { code } = await owner('/api/share/open', 'POST');
    await manager.connect(`127.0.0.1:${proxy.address().port}`, code);
    await waitFor(async () => (await manager.list()).length === ITEMS.length, 'A to scan');
  };
  await connectOnce();

  await t.test('offers only the same recording with other lyrics', async () => {
    const state = await offers(manager);
    assert.deepStrictEqual(state.offers.map((o) => o.title).sort(), ['Edited', 'Synced']);
    assert.strictEqual(state.failed, 0);
    const offer = state.offers.find((o) => o.title === 'Synced');
    assert.deepStrictEqual([offer.theirs.aiSync, offer.ours.aiSync], ['Big PC', null]);
    assert.ok(offer.theirs.changedAt > 0 && offer.ours.changedAt > 0);
  });

  await t.test('a plain pull leaves differing lyrics alone', async () => {
    const ids = await manager.list();
    await pull(
      manager,
      ids.map(({ kind, id }) => ({ kind, id })),
    );
    for (const name of ITEMS) assert.strictEqual(read(name), originals[name], name);
  });

  await t.test('another recording is not taken even when asked', async () => {
    const [state] = await pull(manager, [take('Cut')]);
    assert.deepStrictEqual([state.status, state.differs], ['differs', ['Song.mp3']]);
    assert.strictEqual(read('Cut'), originals.Cut);
    assert.deepStrictEqual(backups('Cut'), []);
  });

  await t.test('a text that names files elsewhere is not taken', async () => {
    const [state] = await pull(manager, [take('Reaching')]);
    assert.deepStrictEqual([state.status, state.differs], ['differs', ['Song.txt']]);
    assert.strictEqual(read('Reaching'), originals.Reaching);
  });

  await t.test('a cancel in the middle changes nothing', async () => {
    stall = /file\?name=Song\.txt/;
    const seen = stalled;
    await manager.start([take('Synced')]);
    await waitFor(() => stalled > seen, 'the download to stall');
    manager.cancel();
    await waitFor(() => !manager.status().running, 'the cancel');
    stall = null;
    assert.strictEqual(manager.status().items[0].status, 'cancelled');
    assert.strictEqual(read('Synced'), originals.Synced);
    assert.deepStrictEqual(backups('Synced'), []);
  });

  const assertTaken = async () => {
    const now = read('Synced').split('\n');
    for (const line of [
      '#MP3:i.mp3',
      '#ORIGINAL:Song.mp3',
      '#VOCALS:v.mp3',
      '#INSTRUMENTAL:i.mp3',
      '#VIDEOGAP:3',
      '#GAP:0',
      ': 8 4 60 Synced',
    ]) {
      assert.ok(now.includes(line), line);
    }
    const [backup] = backups('Synced');
    assert.strictEqual(
      fs.readFileSync(path.join(folder('Synced'), backup), 'utf-8'),
      originals.Synced,
    );
    await scanner.initialScan();
    await scanner.refreshSongFolder(folder('Synced'));
    const inFolder = scanner.getSongCache().filter((s) => s.folder === folder('Synced'));
    assert.strictEqual(inFolder.length, 1, 'the backup is no song');
    assert.strictEqual(inFolder[0].hasSeparation, true);
  };

  await t.test('takes them on request, with a backup', async () => {
    const before = byTitle('Synced').id;
    const [state] = await pull(manager, [take('Synced')]);
    assert.deepStrictEqual([state.status, state.error, state.lyrics], ['done', null, true]);
    assert.strictEqual(byTitle('Synced').id, before);
    await assertTaken();
    assert.deepStrictEqual(
      (await offers(manager)).offers.map((o) => o.title),
      ['Edited'],
    );
  });

  await t.test(
    'takes them into a text that is not UTF-8 and keeps its umlauts (#2604)',
    async () => {
      const file = path.join(folder('Edited'), 'Song.txt');
      const own = Buffer.from(plain('Edited', '#EDITION:Für Ärzte'), 'latin1');
      fs.writeFileSync(file, own);
      await scanner.refreshSongFolder(folder('Edited'));
      const [state] = await pull(manager, [take('Edited')]);
      assert.deepStrictEqual([state.status, state.error], ['done', null]);
      assert.match(read('Edited'), /^#EDITION:Für Ärzte$/m);
      assert.match(read('Edited'), /Edited there$/m);
      const [backup] = backups('Edited');
      assert.ok(fs.readFileSync(path.join(folder('Edited'), backup)).equals(own));

      fs.writeFileSync(file, originals.Edited);
      await scanner.refreshSongFolder(folder('Edited'));
    },
  );

  await t.test('the same with a paired host over its TLS port', async () => {
    manager.disconnect();
    await owner('/api/share/close', 'POST');
    for (const backup of backups('Synced')) fs.rmSync(path.join(folder('Synced'), backup));
    fs.writeFileSync(path.join(folder('Synced'), 'Song.txt'), originals.Synced);
    await scanner.refreshSongFolder(folder('Synced'));

    await pairHosts({ manager, stateDir: dirs.bState, owner, port });
    await owner('/api/share/close', 'POST');
    const [{ id }] = manager.hosts.list();
    await manager.connectRemembered(id);
    assert.match(manager.status().source.url, /^https:/);
    const state = await offers(manager);
    assert.deepStrictEqual(state.offers.map((o) => o.title).sort(), ['Edited', 'Synced']);
    const [job] = await pull(manager, [take('Synced')]);
    assert.deepStrictEqual([job.status, job.error], ['done', null]);
    await assertTaken();
    manager.disconnect();
  });
});
