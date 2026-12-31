const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('GET /api/browse lists folders for the folder picker (#1526, #1607)', async (t) => {
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const app = await createGalaxyServer({ activePlugins: ['melodiq'] });

  // realpath: the temporary folder is a link on macOS
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'nexumia-browse-')));
  const home = path.join(root, 'home');
  fs.mkdirSync(path.join(home, 'Music', 'Artist'), { recursive: true });
  fs.mkdirSync(path.join(home, '.config'));
  fs.writeFileSync(path.join(home, 'notes.txt'), 'x');
  fs.mkdirSync(path.join(root, 'elsewhere'));
  t.mock.method(os, 'homedir', () => home);
  const guest = serverConfig.createApiKey('Guest', false, false);
  serverConfig.addDirectory(path.join(home, 'Music'));
  t.after(() => {
    serverConfig.deleteApiKey(guest.id);
    serverConfig.removeDirectory(path.join(home, 'Music'));
    fs.rmSync(root, { recursive: true, force: true });
  });

  const browse = async (folder, token = serverConfig.token) => {
    const query = folder === undefined ? '' : `?path=${encodeURIComponent(folder)}`;
    const res = await app.request(`/api/browse${query}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    return { status: res.status, ...(await res.json()) };
  };

  await t.test('only for management rights', async () => {
    assert.strictEqual((await browse(home, guest.token)).status, 403);
    assert.strictEqual((await app.request('/api/browse')).status, 401);
  });

  await t.test('starts at home, without files and hidden folders', async () => {
    assert.deepStrictEqual(await browse(), { status: 200, current: home, dirs: ['..', 'Music'] });
  });

  await t.test('".." and a trailing slash work inside home and libraries', async () => {
    const music = path.join(home, 'Music');
    for (const [asked, current] of [
      [`${music}/Artist/..`, music],
      [`${music}/..`, home],
      [`${music}/`, music],
      [`${home}/..`, root],
    ]) {
      const res = await browse(asked);
      assert.strictEqual(res.status, 200, asked);
      assert.strictEqual(res.current, current, asked);
    }
  });

  await t.test('folders outside home and libraries can be picked too', async () => {
    const res = await browse(path.join(root, 'elsewhere'));
    assert.deepStrictEqual(res.dirs, ['..']);
  });

  await t.test('the file system root has no parent', async () => {
    const res = await browse(path.parse(root).root);
    assert.strictEqual(res.status, 200);
    assert.ok(!res.dirs.includes('..'));
  });

  await t.test('says what is wrong with a path', async () => {
    assert.strictEqual((await browse(path.join(home, 'missing'))).status, 404);
    assert.strictEqual((await browse(path.join(home, 'notes.txt'))).status, 400);
  });
});
