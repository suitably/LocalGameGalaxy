import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import { createSignalingServer } from '../src/server.js';

const server = createSignalingServer();
let base;

before(
  () =>
    new Promise((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        base = `127.0.0.1:${server.http.address().port}`;
        resolve();
      });
    }),
);

after(() => new Promise((resolve) => server.close(resolve)));

const get = (path) => fetch(`http://${base}${path}`, { headers: { connection: 'close' } });

for (const path of ['/health', '/api/health']) {
  test(`GET ${path} reports the service as healthy`, async () => {
    const res = await get(path);
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.status, 'ok');
    assert.equal(typeof body.torrents, 'number');
  });
}

test('GET / describes the tracker', async () => {
  const body = await (await get('/')).json();
  assert.equal(body.protocol, 'bittorrent-tracker-ws');
  // the release, not a number of its own (#1751)
  const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(body.version, version);
});

test('GET /stats is still answered by the tracker', async () => {
  const res = await get('/stats');
  assert.equal(res.status, 200);
  assert.match(await res.text(), /torrents/);
});

test('a WebSocket announce is accepted', { timeout: 5000 }, async () => {
  const id = () => randomBytes(10).toString('hex'); // 20 characters, as the protocol wants
  const socket = new WebSocket(`ws://${base}`);
  await new Promise((resolve, reject) => {
    socket.onopen = resolve;
    socket.onerror = reject;
  });
  const reply = new Promise((resolve) => {
    socket.onmessage = (event) => resolve(JSON.parse(event.data));
  });
  const infoHash = id();
  socket.send(
    JSON.stringify({
      action: 'announce',
      info_hash: infoHash,
      peer_id: id(),
      event: 'started',
      numwant: 0,
      uploaded: 0,
      downloaded: 0,
    }),
  );
  const message = await reply;
  assert.equal(message.action, 'announce');
  assert.equal(message.info_hash, infoHash);
  socket.close();
});
