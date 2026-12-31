const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// #2291: apps before the fix stored image addresses with the key of whoever saved the game.
test('Stored games never hand out the key of whoever saved them (#2291)', async (t) => {
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const { withoutMediaKeys } = require('../dist/plugins/tabletop/services/mediaAddresses.js');
  const {
    scanGames,
    getGameCache,
    isScanning,
  } = require('../dist/plugins/tabletop/services/scanner.js');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tabletop-keys-'));
  const image = path.join(dir, 'Frank’s "best" (1).png');
  fs.writeFileSync(image, Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  const KEY = 'KEY-OF-THE-SAVER';
  const media = (host, key = KEY) =>
    `${host}/tabletop/media?path=${encodeURIComponent(image)}&token=${key}`;
  const OLD_HOSTS = ['http://192.168.7.7:3979', 'https://old-name.trycloudflare.com'];
  const remote = 'https://i.imgur.com/x.png';
  /** What an old app stored: two addresses of the server, one of the image proxy, other values. */
  const oldGame = (name) => ({
    name,
    rules: 'Say "token=" \\ and draw',
    widgets: {
      a: { type: 'card', image: media(OLD_HOSTS[0]) },
      b: { type: 'card', image: media(OLD_HOSTS[1]) },
      c: {
        type: 'card',
        image: `${OLD_HOSTS[0]}/tabletop/proxy-image?url=${encodeURIComponent(remote)}&token=${KEY}`,
      },
      d: { type: 'card', image: 'https://example.org/a.png?token=not-ours' },
    },
  });
  const write = (file, value) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(value, null, 2));
  };

  serverConfig.tabletopDirectories = [dir];
  const root = serverConfig.tabletopSaveRoot;
  const states = path.join(root, '.states');
  write(path.join(dir, 'shelf.json'), { name: 'Shelf', widgets: { a: { type: 'card' } } });
  write(path.join(root, 'Old', 'game.json'), oldGame('Old'));

  const app = await createGalaxyServer({ port: 3000, activePlugins: ['tabletop'] });
  while (isScanning()) await new Promise((r) => setTimeout(r, 10));
  await scanGames();
  const idOf = (name) => getGameCache().find((g) => g.name === name).id;

  const saver = serverConfig.createApiKey('Saver', false, false, {
    allowTabletopSaves: true,
    allowTabletopTemplates: true,
  });
  const reader = serverConfig.createApiKey('Reader', false, false);
  const saveFile = path.join(states, 'saves', 'old1.json');
  write(saveFile, {
    id: 'old1',
    gameId: idOf('Shelf'),
    name: 'Friday',
    ownerId: saver.id,
    ownerName: 'Saver',
    savedAt: 1,
    game: oldGame('Shelf'),
  });
  write(path.join(states, 'templates', `${idOf('Shelf')}.json`), oldGame('Shelf'));
  t.after(() => {
    for (const k of [saver, reader]) serverConfig.deleteApiKey(k.id);
    serverConfig.tabletopDirectories = [];
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const call = async (key, method, url, body) => {
    const res = await app.request(url, {
      method,
      headers: { Authorization: `Bearer ${key.token}`, 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    assert.ok(res.ok, `${method} ${url}: ${res.status}`);
    return res.json();
  };
  const raw = async (name) =>
    JSON.parse((await call(reader, 'GET', `/api/tabletop/games/${idOf(name)}/raw`)).rawJson);

  /** The old game as the reader gets it: complete, with images that load with the reader's key. */
  const assertReadable = async (game, name) => {
    const text = JSON.stringify(game);
    assert.ok(!text.includes(KEY));
    for (const host of OLD_HOSTS) assert.ok(!text.includes(host), 'no key goes to an old address');
    const { a, b, c, d } = game.widgets;
    const expected = oldGame(name);
    assert.deepStrictEqual(
      { ...game, widgets: { ...game.widgets, a: 0, b: 0, c: 0 } },
      { ...expected, widgets: { ...expected.widgets, a: 0, b: 0, c: 0 } },
    );
    assert.strictEqual(a.image, b.image);
    assert.strictEqual(c.image, remote);
    assert.strictEqual(d.image, 'https://example.org/a.png?token=not-ours');
    const url = new URL(a.image);
    assert.strictEqual(url.searchParams.get('token'), reader.token);
    const res = await app.request(url.pathname + url.search);
    assert.strictEqual(res.status, 200);
    await res.arrayBuffer();
  };

  await t.test('an old table state', async () => {
    const save = await call(reader, 'GET', '/api/tabletop/saves/old1');
    assert.strictEqual(save.name, 'Friday');
    await assertReadable(save.game, 'Shelf');
  });

  await t.test('an old default template', async () => assertReadable(await raw('Shelf'), 'Shelf'));

  await t.test('an old saved game', async () => assertReadable(await raw('Old'), 'Old'));

  await t.test('filing an old save under another game drops the key from the file', async () => {
    await call(saver, 'PUT', '/api/tabletop/saves/old1/game-id', { gameId: 'other' });
    const text = fs.readFileSync(saveFile, 'utf-8');
    assert.ok(!text.includes(KEY));
    assert.ok(text.includes(media(OLD_HOSTS[0], '')));
  });

  await t.test('what an old app sends is stored without the key', async () => {
    const url = '/api/tabletop/saves';
    const { id } = await call(saver, 'POST', url, {
      name: 'New',
      gameId: 'g',
      game: oldGame('Shelf'),
    });
    const templateUrl = `/api/tabletop/games/${idOf('Shelf')}/template`;
    await call(saver, 'PUT', templateUrl, { game: oldGame('Shelf') });
    const saved = await call(saver, 'POST', '/api/tabletop/games', { game: oldGame('Fresh') });
    const files = [
      path.join(states, 'saves', `${id}.json`),
      path.join(states, 'templates', `${idOf('Shelf')}.json`),
      getGameCache().find((g) => g.id === saved.id).jsonPath,
    ];
    for (const file of files) {
      const text = fs.readFileSync(file, 'utf-8');
      assert.ok(!text.includes(KEY), file);
      assert.ok(text.includes(encodeURIComponent(image)), file);
    }
  });

  await t.test('finds the key wherever it stands and leaves the rest alone', () => {
    const at = (query) =>
      JSON.stringify({ a: `http://h/x/tabletop/media?${query}`, b: '&token=b' });
    assert.strictEqual(withoutMediaKeys(at('token=k&path=p')), at('token=&path=p'));
    assert.strictEqual(withoutMediaKeys(at('path=p')), at('path=p'));
    const nested = encodeURIComponent('http://h/tabletop/media?path=p&token=k');
    assert.strictEqual(
      withoutMediaKeys(`"http://h/tabletop/proxy-image?url=${nested}&token=k"`),
      '"http://h/tabletop/media?path=p&token="',
    );
  });

  await t.test('a large game without spaces is searched quickly', () => {
    const started = Date.now();
    withoutMediaKeys(JSON.stringify('http://'.repeat(1_000_000)));
    assert.ok(Date.now() - started < 10_000);
  });
});
