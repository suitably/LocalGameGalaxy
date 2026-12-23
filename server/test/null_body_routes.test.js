const test = require('node:test');
const assert = require('node:assert');

const { serverConfig } = require('../dist/config.js');
const { createGalaxyServer } = require('../dist/core/app.js');

/** `null` is valid JSON, so it passes the parser and used to end in a 500 (#1271). */
test('a JSON `null` body gets the same answer as an empty one', async (t) => {
  const app = await createGalaxyServer({ port: 0, activePlugins: ['melodiq'] });
  const send = (method, url, body) =>
    app.request(
      url,
      {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${serverConfig.token}`,
        },
        body,
      },
      { incoming: { socket: { remoteAddress: '192.168.1.5' } } },
    );

  for (const [method, url, status, error] of [
    ['POST', '/api/pair', 401, 'Invalid or expired pairing code.'],
    ['POST', '/api/share/redeem', 401, 'Invalid or expired share code.'],
    ['PUT', '/api/songs/x/txt', 400, 'Missing txtContent'],
    ['POST', '/api/separator/job', 400, 'No valid jobs provided'],
    ['POST', '/api/usdb/download', 400, 'No valid jobs provided'],
  ]) {
    await t.test(`${method} ${url}`, async () => {
      for (const body of ['null', '{}']) {
        const res = await send(method, url, body);
        assert.strictEqual(res.status, status, body);
        assert.deepStrictEqual(await res.json(), { error }, body);
      }
    });
  }

  for (const url of ['/api/separator/job', '/api/usdb/download']) {
    await t.test(`POST ${url} skips list entries that are not objects`, async () => {
      const res = await send('POST', url, '[null, 5, "x", []]');
      assert.strictEqual(res.status, 400);
      assert.deepStrictEqual(await res.json(), { error: 'No valid jobs provided' });
    });
  }
});
