const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');

const { freePort } = require('../test-support/paired-hosts.cjs');
const { linkCalls, makeLibraries, startWith } = require('../test-support/share-one-plugin.cjs');

const waitFor = async (check, what, timeoutMs = 20000) => {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const value = await check();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`Timed out waiting for ${what}`);
};

test('library sharing without the Melodiq plugin', async (t) => {
  const { dir, songs, games, log, call, shared } = await startWith(t, ['tabletop']);
  const scans = () => log.filter((line) => line.startsWith('[Scanner]'));

  await t.test('the manifest holds the table games and no song library is read', async () => {
    const { items } = await (await shared('/api/share/manifest')).json();
    assert.deepStrictEqual(
      items.map((i) => [i.kind, i.title]),
      [['tabletop', 'Own Game']],
    );
    assert.strictEqual(
      (await shared(`/api/share/items/tabletop/${encodeURIComponent(items[0].id)}`)).status,
      200,
    );
    assert.strictEqual((await shared('/api/share/items/song/any')).status, 404);
    assert.deepStrictEqual(scans(), []);
  });

  await t.test('there are no routes for vocal separation', async () => {
    for (const url of ['process', 'process/hosts', 'process/songs', 'auto', 'auto/backlog']) {
      assert.strictEqual((await call(`/api/share/pull/${url}`)).status, 404, url);
    }
    // the copying side is there
    assert.strictEqual((await call('/api/share/pull/status')).status, 200);
    assert.deepStrictEqual(scans(), []);
  });

  await t.test('a paired host gets no songs and learns that none can be separated', async () => {
    const link = linkCalls(dir);
    const { items } = await (await link('/api/share/manifest')).json();
    assert.deepStrictEqual(
      items.map((i) => i.kind),
      ['tabletop'],
    );
    const capability = await (await link('/api/share/process')).json();
    assert.strictEqual(capability.available, false);
    assert.strictEqual(capability.reason, 'no_library');
    assert.strictEqual((await link('/api/share/process/requests', 'POST')).status, 404);
    assert.deepStrictEqual(scans(), []);
  });

  await t.test('from a server with songs only the table games are taken', async (t) => {
    const other = path.join(dir, 'other');
    const theirs = makeLibraries(other);
    fs.renameSync(
      path.join(theirs.songs, 'Band - Song'),
      path.join(theirs.songs, 'Band - Another Song'),
    );
    fs.renameSync(path.join(theirs.games, 'Own Game'), path.join(theirs.games, 'Their Game'));
    fs.writeFileSync(path.join(other, 'config.json'), '{}');
    const port = await freePort();
    const child = spawn(process.execPath, [path.join(__dirname, '..', 'dist', 'index.js')], {
      env: {
        PATH: process.env.PATH,
        CONFIG_PATH: path.join(other, 'config.json'),
        TOKEN: 'other-token',
        PORT: String(port),
        HOST_LINK: 'off',
        HOST_DISCOVERY: 'off',
        MUSIC_DIR: theirs.songs,
        TABLETOP_DIR: theirs.games,
        NOTES_DIR: path.join(other, 'notes'),
        DRAWPOT_DIR: path.join(other, 'drawpots'),
        PLUGINS: 'melodiq,tabletop',
        NO_BROWSER: 'true',
      },
      stdio: 'ignore',
    });
    t.after(async () => {
      const ended = once(child, 'exit');
      if (child.kill()) await ended;
    });
    const origin = `http://127.0.0.1:${port}`;
    await waitFor(
      async () => (await fetch(`${origin}/health`).catch(() => null))?.ok === true,
      'the other server to start',
    );
    const auth = { Authorization: 'Bearer other-token' };
    const open = async () =>
      (await fetch(`${origin}/api/share/open`, { method: 'POST', headers: auth })).json();

    // what the other server shares, read straight from it
    const { token } = await (
      await fetch(`${origin}/api/share/redeem`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: (await open()).code }),
      })
    ).json();
    const all = await waitFor(async () => {
      const res = await fetch(`${origin}/api/share/manifest`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const { items } = await res.json();
      return items.length === 2 && items;
    }, 'the other server to scan');

    const connected = await call('/api/share/pull/connect', 'POST', {
      address: `127.0.0.1:${port}`,
      code: (await open()).code,
    });
    assert.strictEqual(connected.status, 200);
    const { items } = await (await call('/api/share/pull/manifest')).json();
    assert.deepStrictEqual(
      items.map((i) => i.kind),
      ['tabletop'],
    );

    // an app that asks for the song all the same
    const song = all.find((i) => i.kind === 'song');
    const asked = [
      { kind: 'song', id: song.id },
      { kind: 'tabletop', id: items[0].id },
    ];
    const started = await call('/api/share/pull/start', 'POST', { items: asked });
    assert.strictEqual(started.status, 200);
    let status;
    await waitFor(async () => {
      status = await (await call('/api/share/pull/status')).json();
      return !status.running;
    }, 'the pull');
    const result = Object.fromEntries(status.items.map((i) => [i.kind, i]));
    assert.strictEqual(result.song.status, 'error');
    assert.match(result.song.error, /Melodiq plugin is switched off/);
    assert.strictEqual(result.tabletop.status, 'done');
    assert.deepStrictEqual(fs.readdirSync(songs), ['Band - Song']);
    assert.ok(fs.existsSync(path.join(games, 'saved', 'Their Game', 'game.json')));
    assert.deepStrictEqual(scans(), []);
  });
});
