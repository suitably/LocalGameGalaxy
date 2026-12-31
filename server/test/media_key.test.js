const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('media keys open /media and nothing else (#2159)', async (t) => {
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');

  const app = await createGalaxyServer({ port: 3000, activePlugins: ['melodiq', 'tabletop'] });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'media-key-'));
  const file = path.join(dir, 'song.mp3');
  fs.writeFileSync(file, 'sound');
  serverConfig.directories.push(dir);
  t.after(() => {
    serverConfig.directories = serverConfig.directories.filter((d) => d !== dir);
    fs.rmSync(dir, { recursive: true, force: true });
  });

  const issue = (token) =>
    app.request('/api/media-key', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
  const media = (key) => app.request(`/media?path=${encodeURIComponent(file)}&token=${key}`);

  await t.test('a key opens a library file, without the token it was made with', async () => {
    const res = await issue(serverConfig.token);
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.headers.get('cache-control'), 'no-store');
    const { key, expiresAt } = await res.json();
    assert.ok(expiresAt > Date.now());
    assert.ok(!key.includes(serverConfig.token));
    const opened = await media(key);
    assert.strictEqual(opened.status, 200);
    assert.strictEqual(await opened.text(), 'sound');
  });

  await t.test('every other route refuses it', async () => {
    const { key } = await (await issue(serverConfig.token)).json();
    const routes = [
      ['GET', '/api/songs'],
      ['GET', '/api/status'],
      ['GET', '/api/auth/me'],
      ['GET', '/api/config/apikeys'],
      ['POST', '/api/config/directories'],
      ['GET', '/api/browse'],
      ['POST', '/api/media-key'],
      ['GET', '/tabletop/media'],
    ];
    for (const [method, route] of routes) {
      for (const [url, headers] of [
        [`${route}?token=${key}`, {}],
        [route, { Authorization: `Bearer ${key}` }],
      ]) {
        const res = await app.request(url, { method, headers });
        assert.strictEqual(res.status, 401, `${method} ${route}`);
      }
    }
  });

  await t.test('only a valid token gets one', async () => {
    assert.strictEqual((await issue('wrong')).status, 401);
    assert.strictEqual((await app.request('/api/media-key', { method: 'POST' })).status, 401);
    assert.strictEqual((await media('media_unknown')).status, 401);
  });

  await t.test('it ends with the API key it was made with', async () => {
    const apiKey = { id: 'tv-host', name: 'Host', token: 'tv_host_token', allowManagement: false };
    serverConfig.apiKeys.push(apiKey);
    const { key } = await (await issue(apiKey.token)).json();
    const before = await media(key);
    await before.text();
    assert.strictEqual(before.status, 200);
    serverConfig.apiKeys.splice(serverConfig.apiKeys.indexOf(apiKey), 1);
    assert.strictEqual((await media(key)).status, 401);
  });

  await t.test('it ends after its time', async (sub) => {
    sub.mock.timers.enable({ apis: ['Date'], now: Date.now() });
    const { key, expiresAt } = await (await issue(serverConfig.token)).json();
    sub.mock.timers.setTime(expiresAt - 1);
    const last = await media(key);
    await last.text();
    assert.strictEqual(last.status, 200);
    sub.mock.timers.setTime(expiresAt);
    assert.strictEqual((await media(key)).status, 401);
  });
});
