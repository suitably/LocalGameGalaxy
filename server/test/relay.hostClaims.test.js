const test = require('node:test');
const assert = require('node:assert');

const { createGalaxyServer } = require('../dist/core/app.js');

const post = (app, url, body) =>
  app.request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

test('relay audit', async (t) => {
  const app = await createGalaxyServer({ port: 0, activePlugins: ['relay'] });

  await t.test(
    'LS-03 a second create of an existing room does not make the caller a host',
    async () => {
      await post(app, '/api/relay/rooms', { roomId: 'ROOM1', hostId: 'alice', hostName: 'Alice' });
      const res = await post(app, '/api/relay/rooms', {
        roomId: 'ROOM1',
        hostId: 'mallory',
        hostName: 'Mallory',
      });
      const body = await res.json();
      const mallory = body.players.find((p) => p.id === 'mallory');
      assert.ok(
        !mallory || mallory.isHost === false,
        "Mallory is listed as a host of Alice's room",
      );
      assert.strictEqual(body.hostId, 'alice', 'the answer names the real host (#1805)');
    },
  );

  await t.test('LS-04 a JSON null body is not a server error', async () => {
    const res = await app.request('/api/relay/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: 'null',
    });
    assert.ok(res.status < 500, `status ${res.status}`);
  });
});
