const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { serverConfig } = require('../dist/config.js');
const { createGalaxyServer } = require('../dist/core/app.js');
const { streamFile } = require('../dist/utils/fileStream.js');
const { Hono } = require('hono');

const post = (app, url, body, headers = {}) =>
  app.request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });

test('relay writes need a room token (#1175)', async () => {
  const app = await createGalaxyServer({ port: 0, activePlugins: ['relay'] });
  const base = '/api/relay/rooms/TOK1';
  const created = await (
    await post(app, '/api/relay/rooms', { roomId: 'TOK1', hostId: 'alice' })
  ).json();
  assert.ok(created.hostToken);
  const host = { 'X-Room-Token': created.hostToken };

  // the host is not seated yet: its id is still not free
  assert.strictEqual((await post(app, `${base}/join`, { playerId: 'alice' })).status, 403);

  const bob = await (await post(app, `${base}/join`, { playerId: 'bob' })).json();
  assert.ok(bob.playerToken);
  assert.strictEqual((await post(app, `${base}/join`, { playerId: 'bob' })).status, 403);
  assert.strictEqual((await post(app, `${base}/leave`, { playerId: 'bob' })).status, 403);

  const takeover = await post(app, '/api/relay/rooms', {
    roomId: 'TOK1',
    hostId: 'bob',
    hostName: 'Mallory',
  });
  assert.strictEqual(takeover.status, 403);

  assert.strictEqual((await post(app, `${base}/state`, { state: 1 })).status, 403);
  const wrong = await post(app, `${base}/state`, { state: 1, token: bob.playerToken });
  assert.strictEqual(wrong.status, 403);
  assert.strictEqual((await post(app, `${base}/state`, { state: 2 }, host)).status, 200);
  const viaBody = await post(app, `${base}/state`, { state: 3, token: created.hostToken });
  assert.strictEqual(viaBody.status, 200);

  const listing = await (await app.request(base)).text();
  assert.ok(!listing.includes(created.hostToken) && !listing.includes(bob.playerToken));
  const again = await (await post(app, '/api/relay/rooms', { roomId: 'TOK1' })).json();
  assert.strictEqual(again.hostToken, undefined);

  const left = await post(app, `${base}/leave`, { playerId: 'bob', token: bob.playerToken });
  assert.strictEqual(left.status, 200);
});

test('changing lyrics or video needs allowSongEditing (#1175)', async (t) => {
  const app = await createGalaxyServer({ port: 0, activePlugins: ['melodiq'] });
  const guest = serverConfig.createApiKey('Guest', false, false);
  const editor = serverConfig.createApiKey('Editor', false, false, { allowSongEditing: true });
  t.after(() => {
    serverConfig.deleteApiKey(guest.id);
    serverConfig.deleteApiKey(editor.id);
  });
  const routes = [
    ['PUT', '/api/songs/x/txt'],
    ['POST', '/api/songs/x/video'],
  ];
  for (const [method, url] of routes) {
    const call = (key) =>
      app.request(url, {
        method,
        headers: { Authorization: `Bearer ${key.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ txtContent: 'x' }),
      });
    assert.strictEqual((await call(guest)).status, 403, `${method} ${url}`);
    assert.notStrictEqual((await call(editor)).status, 403, `${method} ${url}`);
  }
});

test('SVG and XML files are served sandboxed (#1175)', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'svg-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'a.svg');
  fs.writeFileSync(file, '<svg xmlns="http://www.w3.org/2000/svg"/>');
  const app = new Hono();
  app.get('/:type', (c) =>
    streamFile(c, file, c.req.param('type') === 'svg' ? 'image/svg+xml' : 'image/png'),
  );
  for (const headers of [{}, { Range: 'bytes=0-3' }]) {
    const res = await app.request('/svg', { headers });
    assert.match(res.headers.get('content-security-policy'), /sandbox/);
    assert.strictEqual(res.headers.get('x-content-type-options'), 'nosniff');
    await res.text();
  }
  const png = await app.request('/png');
  assert.strictEqual(png.headers.get('content-security-policy'), null);
  await png.text();
});
