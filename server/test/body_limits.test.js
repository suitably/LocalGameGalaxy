// #1532: a body that is too large is refused before a route reads it. Real HTTP, as app.request()
// does not run the Node adapter.
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { serve } = require('@hono/node-server');

const KIB = 1024;
const MIB = 1024 * KIB;

test('request bodies are limited', async (t) => {
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const app = await createGalaxyServer({
    port: 0,
    activePlugins: ['relay', 'melodiq', 'tabletop', 'drawpot'],
  });
  let server;
  const port = await new Promise((resolve) => {
    server = serve({ fetch: app.fetch, port: 0 }, (info) => resolve(info.port));
  });
  t.after(() => server.close());

  /** Sends `bytes` of JSON, with Content-Length or in chunks; resolves to status and body. */
  const send = (method, path, bytes, { chunked = false, token } = {}) =>
    new Promise((resolve, reject) => {
      const body = JSON.stringify({ x: 'a'.repeat(bytes - 8) });
      const headers = {
        'Content-Type': 'application/json',
        Origin: 'https://games.example',
        ...(chunked ? {} : { 'Content-Length': body.length }),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      };
      let answered = false;
      const req = http.request({ port, path, method, headers, agent: false }, (res) => {
        answered = true;
        let text = '';
        res.on('data', (chunk) => (text += chunk));
        res.on('end', () => resolve({ status: res.statusCode, text, headers: res.headers }));
      });
      // the server may close the connection while the rest of a refused body is still on its way
      req.on('error', (e) => answered || reject(e));
      if (chunked)
        for (let i = 0; i < body.length; i += 64 * KIB) req.write(body.slice(i, i + 64 * KIB));
      req.end(chunked ? undefined : body);
    });

  for (const chunked of [false, true]) {
    const how = chunked ? 'in chunks' : 'with Content-Length';
    await t.test(`routes without a token take 256 KiB, ${how}`, async () => {
      for (const path of [
        '/api/pair',
        '/api/share/redeem',
        '/api/relay/rooms',
        '/api/drawpot/abcdef/draw',
      ]) {
        const res = await send('POST', path, 2 * MIB, { chunked });
        assert.strictEqual(res.status, 413, path);
        assert.deepStrictEqual(JSON.parse(res.text), { error: 'Request body too large' });
        assert.ok(res.headers['access-control-allow-origin'], 'readable for the web app');
        // reaches the route; the draw pot then refuses more than 64 KB itself, with its own 413
        const smaller = await send('POST', path, 200 * KIB, { chunked });
        assert.notStrictEqual(smaller.text, res.text, path);
      }
    });

    await t.test(`other routes take 5 MiB, tabletop games more, ${how}`, async () => {
      const { token } = serverConfig;
      const status = async (method, path, bytes, options) =>
        (await send(method, path, bytes, { chunked, ...options })).status;
      assert.strictEqual(await status('PUT', '/api/songs/x/txt', 6 * MIB, { token }), 413);
      // read and refused by the route itself
      assert.strictEqual(await status('PUT', '/api/songs/x/txt', 4 * MIB, { token }), 400);
      assert.strictEqual(await status('POST', '/api/tabletop/games', 6 * MIB, { token }), 400);
      assert.strictEqual(await status('POST', '/api/tabletop/games', 6 * MIB), 401);
      assert.strictEqual(await status('POST', '/api/songs/x/video', 6 * MIB), 401);
    });
  }

  await t.test('tabletop games above 100 MiB are refused', async () => {
    const res = await app.request('/api/tabletop/games', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${serverConfig.token}`,
        'Content-Length': String(101 * MIB),
      },
      body: '{}',
    });
    assert.strictEqual(res.status, 413);
  });
});
