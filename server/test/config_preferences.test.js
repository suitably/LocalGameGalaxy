const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'nexumia-config-routes-')));
const envDir = path.join(root, 'from-environment');
fs.mkdirSync(envDir);
process.env.MUSIC_DIR = envDir;

const { serverConfig } = require('../dist/config.js');
const { createGalaxyServer } = require('../dist/core/app.js');
const http = require('../dist/utils/http.js');

test.after(() => fs.rmSync(root, { recursive: true, force: true }));

test('server config routes check what they store (#1539, #1608)', async (t) => {
  const app = await createGalaxyServer({ activePlugins: ['melodiq'] });
  const guest = serverConfig.createApiKey('Guest', false, false);
  const file = path.join(root, 'file.txt');
  fs.writeFileSync(file, 'x');
  const library = path.join(root, 'library');
  fs.mkdirSync(library);

  const send = async (method, route, body, token = serverConfig.token) => {
    const res = await app.request(`/api/config/${route}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: res.status, body: await res.json() };
  };

  await t.test('a key without management rights changes nothing', async () => {
    for (const [method, route, body] of [
      ['POST', 'preferences', { defaultDownloadMode: 'mp4' }],
      ['POST', 'download-dir', { dir: library }],
      ['POST', 'usdb-credentials', { username: 'u', password: 'p' }],
      ['POST', 'directories', { path: library }],
      ['DELETE', 'directories', { path: envDir }],
    ]) {
      const { status } = await send(method, route, body, guest.token);
      assert.strictEqual(status, 403, `${method} ${route}`);
    }
  });

  await t.test('preferences: only known download modes', async () => {
    const saved = await send('POST', 'preferences', { defaultDownloadMode: 'mp4' });
    assert.strictEqual(saved.status, 200);
    for (const mode of ['rm -rf', 42, true, '']) {
      const res = await send('POST', 'preferences', {
        defaultDownloadMode: mode,
        autoVocalSeparation: true,
      });
      assert.strictEqual(res.status, 400, String(mode));
    }
    await send('POST', 'preferences', { autoVocalSeparation: 'yes' });
    assert.deepStrictEqual((await send('GET', 'preferences')).body, {
      defaultDownloadMode: 'mp4',
      autoVocalSeparation: false,
    });
  });

  await t.test('folders: a file, a missing folder and no path are refused', async () => {
    for (const bad of [file, path.join(root, 'missing'), '', undefined, 7]) {
      assert.strictEqual((await send('POST', 'directories', { path: bad })).status, 400);
      assert.strictEqual((await send('POST', 'download-dir', { dir: bad })).status, 400);
    }
    assert.deepStrictEqual((await send('GET', 'directories')).body, [envDir]);
  });

  await t.test('folders: stored as absolute paths', async () => {
    const relative = path.relative(process.cwd(), library);
    const added = await send('POST', 'directories', { path: relative });
    assert.deepStrictEqual(added.body, [library, envDir]);

    assert.strictEqual((await send('POST', 'download-dir', { dir: relative })).status, 200);
    assert.deepStrictEqual((await send('GET', 'download-dir')).body, { downloadDir: library });

    const removed = await send('DELETE', 'directories', { path: `${library}/` });
    assert.deepStrictEqual(removed.body, [envDir]);
  });

  await t.test(
    'folders: one from MUSIC_DIR cannot be removed, and the answer says so',
    async () => {
      const res = await send('DELETE', 'directories', { path: envDir });
      assert.strictEqual(res.status, 409);
      assert.match(res.body.error, /MUSIC_DIR/);
      assert.deepStrictEqual((await send('GET', 'directories')).body, [envDir]);
    },
  );

  await t.test('USDB login: tested before it is stored, the password never leaves', async (t2) => {
    let accepts = false;
    const login = t2.mock.method(http, 'httpsPost', async () => ({
      status: 200,
      body: accepts ? '<a>logout</a>' : 'wrong',
      cookies: ['PHPSESSID=abc; path=/'],
    }));
    const sentPassword = () =>
      new URLSearchParams(login.mock.calls.at(-1).arguments[1]).get('pass');

    assert.strictEqual((await send('POST', 'usdb-credentials', { password: 'p' })).status, 400);
    assert.strictEqual(login.mock.callCount(), 0);

    const first = { username: 'singer', password: 'secret-1' };
    assert.strictEqual((await send('POST', 'usdb-credentials', first)).status, 400);
    assert.deepStrictEqual((await send('GET', 'usdb-credentials')).body, {
      username: '',
      hasPassword: false,
    });

    accepts = true;
    assert.strictEqual((await send('POST', 'usdb-credentials', first)).status, 200);
    assert.deepStrictEqual((await send('GET', 'usdb-credentials')).body, {
      username: 'singer',
      hasPassword: true,
    });

    // the masked field of the settings form, or an empty one, keeps the stored password
    for (const password of ['********', '']) {
      await send('POST', 'usdb-credentials', { username: 'singer', password });
      assert.strictEqual(sentPassword(), 'secret-1');
    }
  });
});
