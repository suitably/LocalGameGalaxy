const test = require('node:test');
const assert = require('node:assert');

test('API keys, rights and feedback work without the Melodiq plugin (#1512)', async (t) => {
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const app = await createGalaxyServer({ activePlugins: ['tabletop'] });

  const send = async (method, url, token, body) => {
    const res = await app.request(url, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: res.status, body: await res.json() };
  };
  const master = serverConfig.token;

  await t.test('GET /api/auth/me names the rights of the caller', async () => {
    const owner = await send('GET', '/api/auth/me', master);
    assert.strictEqual(owner.status, 200);
    assert.deepStrictEqual(owner.body, {
      scanning: false,
      count: 0,
      authenticated: true,
      isAdmin: true,
      allowManagement: true,
      allowSongDeletion: true,
      allowSongEditing: true,
      role: 'admin',
      name: 'Master',
    });
    const guest = serverConfig.createApiKey('Phone', false, true);
    const { body } = await send('GET', '/api/auth/me', guest.token);
    assert.deepStrictEqual(
      [body.name, body.role, body.allowManagement, body.allowSongDeletion, body.allowSongEditing],
      ['Phone', 'guest', false, true, false],
    );
  });

  await t.test('a key can be created, changed, listed and revoked', async () => {
    const url = '/api/config/apikeys';
    const created = await send('POST', url, master, { name: 'TV' });
    assert.strictEqual(created.status, 200);
    const one = `${url}/${created.body.id}`;
    const changed = await send('PUT', one, master, { allowManagement: true });
    assert.strictEqual(changed.body.allowManagement, true);
    const names = (await send('GET', url, master)).body.map((key) => key.name);
    assert.ok(names.includes('TV'));
    assert.strictEqual((await send('DELETE', one, master)).status, 200);
    assert.strictEqual((await send('GET', url, created.body.token)).status, 401);
  });

  await t.test('no token, or one without the right, is refused', async () => {
    for (const [method, url] of [
      ['GET', '/api/auth/me'],
      ['GET', '/api/config/apikeys'],
      ['DELETE', '/api/config/apikeys/x'],
      ['POST', '/api/feedback'],
    ]) {
      assert.strictEqual((await send(method, url)).status, 401, `${method} ${url}`);
    }
    const guest = serverConfig.createApiKey('Guest').token;
    assert.strictEqual((await send('GET', '/api/config/apikeys', guest)).status, 403);
    assert.strictEqual((await send('DELETE', '/api/config/apikeys/x', guest)).status, 403);
  });

  await t.test('the song routes stay with the plugin', async () => {
    assert.strictEqual((await app.request('/api/status')).status, 404);
  });
});
