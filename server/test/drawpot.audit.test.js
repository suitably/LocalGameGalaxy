const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexumia-drawpot-audit-'));
process.env.DRAWPOT_DIR = dir;
process.env.SECURITY_TOKEN = 'drawpot-audit-token';

const { createGalaxyServer } = require('../dist/core/app.js');

test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

const json = (method, body, headers = {}) => ({
  method,
  headers: { 'Content-Type': 'application/json', ...headers },
  body: body === undefined ? undefined : JSON.stringify(body),
});

test('draw pot audit', async (t) => {
  const app = await createGalaxyServer({ port: 0, activePlugins: ['drawpot'] });

  await t.test(
    'LS-01 creating a pot with a trailing slash still needs the server token',
    async () => {
      const res = await app.request('/api/drawpot/', json('POST', { title: 'T', entries: ['A'] }));
      assert.strictEqual(res.status, 401);
    },
  );

  await t.test(
    'LS-02 secret santa draw with an unknown identity id is a 400, not a 500',
    async () => {
      const auth = { Authorization: `Bearer ${process.env.SECURITY_TOKEN}` };
      const created = await app.request(
        '/api/drawpot',
        json(
          'POST',
          { title: 'Santa', entries: ['Anna', 'Ben', 'Cleo'], settings: { mode: 'secret-santa' } },
          auth,
        ),
      );
      assert.strictEqual(created.status, 201);
      const pot = await created.json();
      // "toString" is 8 characters, so it survives the identityId.slice(0, 8) in the HTTP layer
      const res = await app.request(
        `/api/drawpot/${pot.id}/draw`,
        json('POST', { participantId: 'participant-1', identityId: 'toString' }),
      );
      assert.strictEqual(res.status, 400);
    },
  );
});

test('draw pot: a failing store is a server error, a bad body is not (#1746)', async (t) => {
  const { handleDrawPotRequest } = require('../dist/plugins/drawpot/core/http.js');
  const log = t.mock.method(console, 'error', () => {});
  const send = (method, url, body, exec) =>
    handleDrawPotRequest(new Request(`http://localhost${url}`, { method, body }), exec);
  const failure = new Error('ENOSPC');
  const broken = async () => {
    throw failure;
  };

  const res = await send('GET', '/api/drawpot/abcdef1234', undefined, broken);
  assert.strictEqual(res.status, 500);
  assert.deepStrictEqual(await res.json(), { error: 'unavailable' });
  assert.deepStrictEqual(log.mock.calls[0].arguments, [
    '[DrawPot]',
    'GET',
    '/api/drawpot/abcdef1234',
    failure,
  ]);

  log.mock.resetCalls();
  const answers = async (body) =>
    (await send('POST', '/api/drawpot/abcdef1234/draw', body, broken)).status;
  assert.strictEqual(await answers('{'), 400);
  assert.strictEqual(await answers('null'), 400);
  assert.strictEqual(await answers('"text"'), 400);
  assert.strictEqual(await answers(JSON.stringify({ x: 'x'.repeat(65 * 1024) })), 413);
  assert.strictEqual(log.mock.callCount(), 0, 'a bad request is not a server failure');
});
