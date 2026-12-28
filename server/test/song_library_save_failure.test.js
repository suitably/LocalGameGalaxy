const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

/** The failing disk is a replaced `fs.writeFileSync`: tests may run as root, whom no mode stops. */
test('A change to the song library that cannot be saved is an error and is undone (#2263)', async (t) => {
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const { melodiqStateDir } = require('../dist/plugins/melodiq/services/stateDir.js');
  const { migrateLibrarySongIds } = require('../dist/plugins/melodiq/services/songLibrary.js');
  const alice = serverConfig.createApiKey('Alice', false, false);
  const app = await createGalaxyServer({ port: 3000, activePlugins: ['melodiq'] });
  const dir = melodiqStateDir();
  const file = path.join(dir, 'melodiq-library.json');
  const errors = [];
  const realError = console.error;
  const realWrite = fs.writeFileSync;
  console.error = (...args) => errors.push(args.join(' '));
  t.after(() => {
    console.error = realError;
    fs.writeFileSync = realWrite;
    serverConfig.deleteApiKey(alice.id);
  });

  const call = async (method, url, body) => {
    const res = await app.request(`/api/melodiq/library${url}`, {
      method,
      headers: { Authorization: `Bearer ${alice.token}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, body: await res.json() };
  };
  /** Runs `action` while the library file can only be written half, as on a full disk. */
  const withFailingDisk = async (code, action) => {
    fs.writeFileSync = (target, data, ...rest) => {
      if (!String(target).startsWith(file)) return realWrite(target, data, ...rest);
      realWrite(target, String(data).slice(0, 10), ...rest);
      throw Object.assign(new Error(`${code}: write`), { code });
    };
    try {
      return await action();
    } finally {
      fs.writeFileSync = realWrite;
    }
  };
  const shown = async () => ({
    favorites: (await call('GET', '/favorites')).body.songIds,
    playlists: (await call('GET', '/playlists')).body,
  });

  assert.strictEqual((await call('PUT', '/favorites', { songIds: ['a', 'b'] })).status, 200);
  const created = await call('POST', '/playlists', { name: 'Party', songs: ['a', 'b', 'c'] });
  assert.strictEqual(created.status, 201);
  const list = `/playlists/${created.body.id}`;
  const before = await shown();
  const stored = fs.readFileSync(file, 'utf-8');

  const changes = [
    ['PUT', '/favorites', { songIds: ['x'] }],
    ['PUT', '/favorites/x'],
    ['DELETE', '/favorites/a'],
    ['POST', '/playlists', { name: 'New', songs: ['a'] }],
    ['PUT', list, { name: 'Renamed', songs: ['x'], shared: true }],
    ['POST', `${list}/songs`, { songs: ['x'] }],
    ['DELETE', `${list}/songs/a`],
    ['PUT', `${list}/songs/a`, { after: 'c' }],
    ['DELETE', list],
  ];
  for (const [code, status, error] of [
    ['ENOSPC', 507, /disk .* full/],
    ['EACCES', 500, /not be saved/],
  ]) {
    for (const [method, url, body] of changes) {
      const name = `${code}: ${method} ${url.replace(created.body.id, ':id')}`;
      await t.test(name, async () => {
        errors.length = 0;
        const answer = await withFailingDisk(code, () => call(method, url, body));
        assert.strictEqual(answer.status, status);
        assert.match(answer.body.error, error);
        assert.match(errors.join('\n'), /Failed to save/);
        assert.deepStrictEqual(await shown(), before);
        assert.strictEqual(fs.readFileSync(file, 'utf-8'), stored);
        assert.deepStrictEqual(
          fs.readdirSync(dir).filter((f) => f.endsWith('.tmp')),
          [],
        );
      });
    }
  }

  await t.test(
    'new song ids after a scan are shown, and written with the next change',
    async () => {
      const songs = [{ id: 'a-new', legacyId: 'a' }];
      await assert.rejects(
        withFailingDisk('ENOSPC', async () => migrateLibrarySongIds(songs)),
        /disk .* full/,
      );
      const now = await shown();
      assert.deepStrictEqual(now.favorites, ['a-new', 'b']);
      assert.deepStrictEqual(now.playlists[0].songs, ['a-new', 'b', 'c']);
      assert.strictEqual(fs.readFileSync(file, 'utf-8'), stored);
    },
  );

  await t.test('once there is room again, a change is saved', async () => {
    assert.strictEqual((await call('PUT', '/favorites/x')).status, 200);
    const onDisk = JSON.parse(fs.readFileSync(file, 'utf-8'));
    assert.deepStrictEqual(onDisk.favorites[alice.id], ['x', 'a-new', 'b']);
    assert.deepStrictEqual(onDisk.playlists[0].songs, ['a-new', 'b', 'c']);
  });
});

test('Old playlists are shown although the library file cannot be written (#2263)', (t) => {
  const { melodiqStateDir } = require('../dist/plugins/melodiq/services/stateDir.js');
  const dir = melodiqStateDir();
  fs.rmSync(path.join(dir, 'melodiq-library.json'), { force: true });
  fs.writeFileSync(
    path.join(dir, 'playlists.json'),
    JSON.stringify([{ id: 'old1', name: 'Old', songs: ['s1'], updatedAt: 1 }]),
  );
  const MODULE = require.resolve('../dist/plugins/melodiq/services/songLibrary.js');
  delete require.cache[MODULE];
  const library = require(MODULE);
  t.mock.method(console, 'error', () => {});
  t.mock.method(fs, 'writeFileSync', () => {
    throw Object.assign(new Error('ENOSPC: write'), { code: 'ENOSPC' });
  });
  assert.deepStrictEqual(
    library.listVisiblePlaylists('master').map((p) => p.name),
    ['Old'],
  );
});
