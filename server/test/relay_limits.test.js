// #1534: the relay needs no API key, so what it keeps in memory is limited.
const test = require('node:test');
const assert = require('node:assert');

test('the relay limits rooms, players and state', async (t) => {
  const { createGalaxyServer } = require('../dist/core/app.js');
  const RELAY_LIMITS = { rooms: 500, playersPerRoom: 64, stateChars: 64 * 1024 };
  const app = await createGalaxyServer({ port: 0, activePlugins: ['relay'] });
  const post = (url, body) =>
    app.request(`/api/relay/rooms${url}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  const tooLarge = 'x'.repeat(RELAY_LIMITS.stateChars);
  const { hostToken } = await (await post('', { roomId: 'R', hostId: 'h', hostName: 'H' })).json();

  await t.test('state', async () => {
    assert.strictEqual((await post('', { roomId: 'L', initialState: tooLarge })).status, 413);
    assert.strictEqual((await app.request('/api/relay/rooms/L')).status, 404);
    const setState = (state) => post('/R/state', { token: hostToken, state });
    assert.strictEqual((await setState({ round: 1 })).status, 200);
    assert.strictEqual((await setState(tooLarge)).status, 413);
    const room = await (await app.request('/api/relay/rooms/R')).json();
    assert.deepStrictEqual(room.state, { round: 1 });
  });

  await t.test('players; one who has a seat can still come back', async () => {
    let seat;
    for (let i = 1; i < RELAY_LIMITS.playersPerRoom; i++) {
      seat = await (await post('/R/join', { playerId: `p${i}` })).json();
    }
    assert.strictEqual(seat.players.length, RELAY_LIMITS.playersPerRoom);
    assert.strictEqual((await post('/R/join', { playerId: 'late' })).status, 409);
    const { playerId, playerToken: token } = seat;
    assert.strictEqual((await post('/R/join', { playerId, token })).status, 200);
    await post('/R/leave', { playerId, token });
    assert.strictEqual((await post('/R/join', { playerId: 'late' })).status, 200);
  });

  await t.test('rooms; the ones that exist can still be used', async () => {
    for (let i = 1; i < RELAY_LIMITS.rooms; i++) {
      assert.strictEqual((await post('', { roomId: `r${i}` })).status, 200);
    }
    assert.strictEqual((await post('', { roomId: 'one-more' })).status, 503);
    assert.strictEqual((await post('', { roomId: 'R' })).status, 200);
  });
});
