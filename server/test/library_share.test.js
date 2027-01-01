const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { ShareStore } = require('../dist/plugins/share/store.js');
const { isLanAddress, isForwarded } = require('../dist/plugins/share/lan.js');

const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');
/** The item hash as documented: SHA-256 over the sorted `name\0sha256\n` lines. */
const itemHash = (files) =>
  sha256(
    files
      .map((f) => `${f.name}\0${f.sha256}\n`)
      .sort()
      .join(''),
  );

test('isLanAddress / isForwarded', () => {
  for (const a of ['127.0.0.1', '10.1.2.3', '172.16.0.9', '172.31.255.1', '192.168.178.20']) {
    assert.strictEqual(isLanAddress(a), true, a);
  }
  for (const a of ['::1', '::ffff:192.168.1.5', 'fe80::1', 'fd12:3456::1', '169.254.3.4']) {
    assert.strictEqual(isLanAddress(a), true, a);
  }
  for (const a of ['8.8.8.8', '172.32.0.1', '100.64.0.1', '2001:db8::1', '::ffff:8.8.8.8']) {
    assert.strictEqual(isLanAddress(a), false, a);
  }
  for (const a of ['unknown', '', undefined, null]) assert.strictEqual(isLanAddress(a), false);
  assert.strictEqual(
    isForwarded((n) => ({ 'x-forwarded-for': '1.2.3.4' })[n]),
    true,
  );
  assert.strictEqual(
    isForwarded((n) => ({ 'cf-connecting-ip': '1.2.3.4' })[n]),
    true,
  );
  assert.strictEqual(
    isForwarded(() => undefined),
    false,
  );
});

test('ShareStore', async (t) => {
  await t.test('one code, one device, bound to its address', () => {
    const store = new ShareStore();
    assert.deepStrictEqual(store.status(), {
      active: false,
      expiresAt: null,
      codePending: false,
      remember: false,
      peer: null,
    });
    const { code, expiresAt } = store.open();
    assert.strictEqual(store.status().codePending, true);

    const first = store.redeem(code, '::ffff:192.168.1.5', 'Laptop');
    assert.strictEqual(first.ok, true);
    assert.strictEqual(first.expiresAt, expiresAt);
    // single use: a second device cannot join with the same code
    assert.deepStrictEqual(store.redeem(code, '192.168.1.6', 'Other'), {
      ok: false,
      reason: 'invalid',
    });

    assert.strictEqual(store.allows(first.token, '192.168.1.5'), true);
    assert.strictEqual(store.allows(first.token, '192.168.1.6'), false);
    assert.strictEqual(store.allows('nope', '192.168.1.5'), false);
    assert.strictEqual(store.allows(null, '192.168.1.5'), false);
    const status = store.status();
    assert.strictEqual(status.codePending, false);
    assert.strictEqual(status.peer.name, 'Laptop');
    assert.strictEqual(status.peer.address, '192.168.1.5');
    assert.strictEqual('token' in status.peer, false);
  });

  await t.test('the share and its token expire; the code expires earlier', () => {
    let now = 0;
    const store = new ShareStore({ codeTtlMs: 100, shareTtlMs: 1000, now: () => now });
    const { code, codeExpiresAt, expiresAt } = store.open();
    assert.strictEqual(codeExpiresAt, 100);
    assert.strictEqual(expiresAt, 1000);
    now = 100;
    assert.strictEqual(store.redeem(code, 'a', 'x').ok, false);
    assert.strictEqual(store.status().codePending, false);

    const second = store.open();
    const joined = store.redeem(second.code, 'a', 'x');
    assert.strictEqual(joined.ok, true);
    now = second.expiresAt - 1;
    assert.strictEqual(store.allows(joined.token, 'a'), true);
    now = second.expiresAt;
    assert.strictEqual(store.allows(joined.token, 'a'), false);
    assert.strictEqual(store.status().active, false);
  });

  await t.test('closing or reopening ends the old code and token', () => {
    const store = new ShareStore();
    const first = store.open();
    const joined = store.redeem(first.code, 'a', 'x');
    const second = store.open();
    assert.strictEqual(store.allows(joined.token, 'a'), false);
    store.close();
    assert.strictEqual(store.redeem(second.code, 'a', 'x').ok, false);
    assert.strictEqual(store.redeem(first.code, 'a', 'x').ok, false);
  });

  await t.test('wrong codes are rate-limited per address, also with no share open', () => {
    const store = new ShareStore({ maxAttempts: 2 });
    assert.strictEqual(store.redeem('x', 'a', 'x').reason, 'invalid');
    assert.strictEqual(store.redeem('x', 'a', 'x').reason, 'invalid');
    const { code } = store.open();
    assert.strictEqual(store.redeem(code, 'a', 'x').reason, 'rate_limited');
    assert.strictEqual(store.redeem(code, 'b', 'x').ok, true);
  });
});

test('Library share routes', async (t) => {
  const notesDir = fs.mkdtempSync(path.join(os.tmpdir(), 'share-notes-'));
  process.env.NOTES_DIR = notesDir;
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const { initialScan } = require('../dist/plugins/melodiq/services/scanner.js');
  const { scanGames, isScanning } = require('../dist/plugins/tabletop/services/scanner.js');

  const library = fs.mkdtempSync(path.join(os.tmpdir(), 'share-songs-'));
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'share-outside-'));
  const songDir = path.join(library, 'Band - Song');
  fs.mkdirSync(path.join(songDir, 'stems'), { recursive: true });
  const txt = '#TITLE:Song\n#ARTIST:Band\n#MP3:Song.mp3\n#BPM:120\n: 0 4 60 La\nE\n';
  fs.writeFileSync(path.join(songDir, 'Song.txt'), txt);
  fs.writeFileSync(path.join(songDir, 'Song.mp3'), '0123456789');
  fs.writeFileSync(path.join(songDir, 'stems', 'vocals.mp3'), 'vox');
  fs.writeFileSync(path.join(songDir, '.hidden'), 'secret');
  fs.writeFileSync(path.join(outside, 'secret.txt'), 'outside');
  fs.symlinkSync(path.join(outside, 'secret.txt'), path.join(songDir, 'link.txt'));
  fs.writeFileSync(
    path.join(library, 'Loose.txt'),
    '#TITLE:Loose\n#ARTIST:X\n#MP3:Loose.mp3\n#BPM:100\n: 0 4 60 a\nE\n',
  );
  fs.writeFileSync(path.join(library, 'Loose.mp3'), 'loose-audio');

  const games = fs.mkdtempSync(path.join(os.tmpdir(), 'share-games-'));
  fs.mkdirSync(path.join(games, 'Own Game', 'assets'), { recursive: true });
  const own = JSON.stringify({ name: 'Own Game', author: 'Me', widgets: { a: { type: 'card' } } });
  fs.writeFileSync(path.join(games, 'Own Game', 'game.json'), own);
  fs.writeFileSync(path.join(games, 'Own Game', 'assets', 'board.png'), 'png-bytes');
  fs.mkdirSync(path.join(games, 'Foreign'));
  fs.writeFileSync(
    path.join(games, 'Foreign', 'game.json'),
    JSON.stringify({ name: 'Foreign', companionPrivate: true, widgets: { a: { type: 'card' } } }),
  );

  // what an app before #2291 saved: the key of whoever saved the game in an image address
  const oldGame = (key) =>
    JSON.stringify({
      name: 'Old Save',
      widgets: {
        a: {
          type: 'card',
          image: `http://10.0.0.9:3000/tabletop/media?path=%2Fx.png&token=${key}`,
        },
        b: { type: 'card', label: 'Zürich' },
      },
    });
  const oldFile = path.join(games, 'Old Save', 'game.json');
  fs.mkdirSync(path.dirname(oldFile));
  fs.writeFileSync(oldFile, oldGame('KEY-OF-THE-SAVER'));

  // the push comes last: creating a key or setting the tabletop directories rebuilds the
  // effective config from the file config and would drop it
  const guest = serverConfig.createApiKey('Guest', false, false);
  serverConfig.tabletopDirectories = [games];
  serverConfig.directories.push(library);
  const store = new ShareStore();
  const app = await createGalaxyServer({
    port: 3000,
    activePlugins: ['melodiq', 'tabletop'],
    shareStore: store,
  });
  await initialScan();
  // the plugin's own start-up scan may still run; a scan requested meanwhile is only queued
  while (isScanning()) await new Promise((resolve) => setTimeout(resolve, 5));
  await scanGames();

  t.after(() => {
    serverConfig.directories = serverConfig.directories.filter((d) => d !== library);
    serverConfig.tabletopDirectories = [];
    delete process.env.NOTES_DIR;
    for (const dir of [library, outside, games, notesDir]) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  const PEER = '192.168.1.5';
  const from = (address) => ({ incoming: { socket: { remoteAddress: address } } });
  const master = { Authorization: `Bearer ${serverConfig.token}` };
  const call = (url, { headers = {}, method = 'GET', body, address = PEER } = {}) =>
    app.request(
      url,
      {
        method,
        headers: body ? { ...headers, 'Content-Type': 'application/json' } : headers,
        body: body ? JSON.stringify(body) : undefined,
      },
      from(address),
    );
  const open = async () =>
    (await call('/api/share/open', { method: 'POST', headers: master })).json();
  const join = async () => {
    const { code } = await open();
    const res = await call('/api/share/redeem', { method: 'POST', body: { code, name: 'Peer' } });
    assert.strictEqual(res.status, 200);
    return { Authorization: `Bearer ${(await res.json()).token}` };
  };

  await t.test('only the owner opens, reads and closes a share', async () => {
    const guestAuth = { Authorization: `Bearer ${guest.token}` };
    for (const [url, method] of [
      ['/api/share/open', 'POST'],
      ['/api/share/status', 'GET'],
      ['/api/share/close', 'POST'],
    ]) {
      assert.strictEqual((await call(url, { method })).status, 401, url);
      assert.strictEqual((await call(url, { method, headers: guestAuth })).status, 403, url);
    }
    const opened = await call('/api/share/open', { method: 'POST', headers: master });
    assert.strictEqual(opened.status, 200);
    assert.strictEqual(opened.headers.get('cache-control'), 'no-store');
    const { code, codeExpiresAt, expiresAt } = await opened.json();
    assert.match(code, /^[0-9a-f]{24}$/);
    assert.ok(codeExpiresAt < expiresAt);
    const closed = await (
      await call('/api/share/close', { method: 'POST', headers: master })
    ).json();
    assert.strictEqual(closed.active, false);
    assert.strictEqual(
      (await call('/api/share/redeem', { method: 'POST', body: { code } })).status,
      401,
    );
  });

  await t.test('redeeming works only straight from the local network', async () => {
    const { code } = await open();
    const body = { code };
    for (const address of ['8.8.8.8', null]) {
      const res = await call('/api/share/redeem', { method: 'POST', body, address });
      assert.strictEqual(res.status, 403, String(address));
    }
    const tunnelled = await call('/api/share/redeem', {
      method: 'POST',
      body,
      address: '127.0.0.1',
      headers: { 'CF-Connecting-IP': '8.8.8.8' },
    });
    assert.strictEqual(tunnelled.status, 403);
    // none of the refused requests used the code up
    assert.strictEqual((await call('/api/share/redeem', { method: 'POST', body })).status, 200);
  });

  await t.test('a share token is not an API key, and API keys are not share tokens', async () => {
    const share = await join();
    for (const url of ['/api/songs', '/api/status', '/api/tabletop/games', '/api/share/status']) {
      assert.strictEqual((await call(url, { headers: share })).status, 401, url);
    }
    assert.strictEqual((await call('/api/share/manifest', { headers: master })).status, 401);
    assert.strictEqual((await call('/api/share/manifest')).status, 401);
    const token = share.Authorization.slice('Bearer '.length);
    assert.strictEqual((await call(`/api/share/manifest?token=${token}`)).status, 401);
    // another device with the stolen token
    assert.strictEqual(
      (await call('/api/share/manifest', { headers: share, address: '192.168.1.6' })).status,
      401,
    );
    assert.strictEqual(
      (await call('/api/share/manifest', { headers: share, address: '8.8.8.8' })).status,
      403,
    );
  });

  await t.test('the manifest lists songs and own games, not third-party games', async () => {
    const share = await join();
    const res = await call('/api/share/manifest', { headers: share });
    assert.strictEqual(res.status, 200);
    const { items, expiresAt } = await res.json();
    assert.strictEqual(expiresAt, store.status().expiresAt);
    const byTitle = Object.fromEntries(items.map((i) => [i.title, i]));
    assert.deepStrictEqual(Object.keys(byTitle).sort(), ['Loose', 'Old Save', 'Own Game', 'Song']);
    const { song, lyrics, ...summary } = byTitle.Song;
    // what another host compares to offer taking the lyrics: a hash of notes and timing
    assert.match(lyrics.key, /^[0-9a-f]{64}$/);
    assert.ok(lyrics.changedAt > 0);
    // enough for another host to list and play it, named like its files
    assert.deepStrictEqual(song.media, { audio: 'Song.mp3', originalAudio: 'Song.mp3' });
    assert.strictEqual(song.txt, 'Song.txt');
    assert.deepStrictEqual(
      { ...summary, id: 'x' },
      {
        kind: 'song',
        id: 'x',
        title: 'Song',
        creator: 'Band',
        folder: 'Band - Song',
        files: 3,
        bytes: txt.length + 10 + 3,
      },
    );
    assert.strictEqual(byTitle.Loose.files, 2);
    assert.strictEqual(byTitle.Loose.folder, '');
    assert.strictEqual(byTitle['Own Game'].kind, 'tabletop');
    assert.strictEqual(byTitle['Own Game'].creator, 'Me');
    assert.strictEqual(byTitle['Own Game'].bytes, own.length + 9);
    assert.strictEqual(JSON.stringify(items).includes(library), false, 'no absolute paths');
  });

  await t.test('an item lists its files with hashes; hidden files and links stay out', async () => {
    const share = await join();
    const { items } = await (await call('/api/share/manifest', { headers: share })).json();
    const song = items.find((i) => i.title === 'Song');
    const detail = await (
      await call(`/api/share/items/song/${song.id}`, { headers: share })
    ).json();
    assert.deepStrictEqual(
      detail.files.map((f) => [f.name, f.size, f.sha256]),
      [
        ['Song.mp3', 10, sha256('0123456789')],
        ['Song.txt', txt.length, sha256(txt)],
        ['stems/vocals.mp3', 3, sha256('vox')],
      ],
    );
    assert.strictEqual(detail.hash, itemHash(detail.files));
    assert.strictEqual(detail.bytes, song.bytes);

    const game = items.find((i) => i.title === 'Own Game');
    const gameDetail = await (
      await call(`/api/share/items/tabletop/${game.id}`, { headers: share })
    ).json();
    assert.deepStrictEqual(
      gameDetail.files.map((f) => f.name),
      ['game.json', 'assets/board.png'],
    );

    const { getGameCache } = require('../dist/plugins/tabletop/services/scanner.js');
    const foreign = getGameCache().find((g) => g.name === 'Foreign');
    assert.ok(foreign.private);
    for (const url of [
      `/api/share/items/tabletop/${foreign.id}`,
      `/api/share/items/tabletop/${foreign.id}/file?name=game.json`,
      '/api/share/items/song/nope',
      `/api/share/items/notes/${song.id}`,
    ]) {
      assert.strictEqual((await call(url, { headers: share })).status, 404, url);
    }
  });

  await t.test('files download whole or by range, and only by a listed name', async () => {
    const share = await join();
    const { items } = await (await call('/api/share/manifest', { headers: share })).json();
    const song = items.find((i) => i.title === 'Song');
    const fileUrl = (name) =>
      `/api/share/items/song/${song.id}/file?name=${encodeURIComponent(name)}`;

    const whole = await call(fileUrl('Song.mp3'), { headers: share });
    assert.strictEqual(whole.status, 200);
    assert.strictEqual(whole.headers.get('accept-ranges'), 'bytes');
    assert.strictEqual(whole.headers.get('content-length'), '10');
    assert.strictEqual(await whole.text(), '0123456789');

    const rest = await call(fileUrl('Song.mp3'), { headers: { ...share, Range: 'bytes=4-' } });
    assert.strictEqual(rest.status, 206);
    assert.strictEqual(rest.headers.get('content-range'), 'bytes 4-9/10');
    assert.strictEqual(await rest.text(), '456789');

    const past = await call(fileUrl('Song.mp3'), { headers: { ...share, Range: 'bytes=10-' } });
    assert.strictEqual(past.status, 416);

    const nested = await call(fileUrl('stems/vocals.mp3'), { headers: share });
    assert.strictEqual(await nested.text(), 'vox');

    for (const name of [
      '.hidden',
      'link.txt',
      '../Loose.txt',
      'stems/../Song.mp3',
      path.join(songDir, 'Song.mp3'),
      path.join(outside, 'secret.txt'),
    ]) {
      assert.strictEqual((await call(fileUrl(name), { headers: share })).status, 404, name);
    }
    assert.strictEqual((await call(fileUrl('Song.mp3'))).status, 401);
  });

  await t.test('an old saved game is shared without the key in it (#2291)', async () => {
    const share = await join();
    const { items } = await (await call('/api/share/manifest', { headers: share })).json();
    const game = items.find((i) => i.title === 'Old Save');
    const url = `/api/share/items/tabletop/${game.id}`;
    const detail = await (await call(url, { headers: share })).json();
    const clean = oldGame('');
    const size = Buffer.byteLength(clean);
    assert.strictEqual(game.bytes, size);
    assert.deepStrictEqual(
      detail.files.map((f) => [f.name, f.size, f.sha256]),
      [['game.json', size, sha256(clean)]],
    );
    for (const headers of [share, { ...share, Range: 'bytes=4-' }]) {
      const res = await call(`${url}/file?name=game.json`, { headers });
      assert.strictEqual(res.status, 200);
      assert.strictEqual(await res.text(), clean);
    }
    assert.strictEqual(fs.readFileSync(oldFile, 'utf-8'), oldGame('KEY-OF-THE-SAVER'));
  });

  await t.test('there is no route that writes through a share', async () => {
    const share = await join();
    for (const method of ['POST', 'PUT', 'DELETE']) {
      for (const url of [
        '/api/share/manifest',
        '/api/share/items/song/x',
        '/api/share/items/song/x/file',
      ]) {
        assert.strictEqual(
          (await call(url, { method, headers: share })).status,
          404,
          `${method} ${url}`,
        );
      }
    }
  });

  await t.test('without a library plugin the share routes do not exist', async () => {
    const bare = await createGalaxyServer({ port: 3000, activePlugins: ['relay'] });
    const res = await bare.request('/api/share/open', { method: 'POST', headers: master });
    assert.strictEqual(res.status, 404);
  });
});
