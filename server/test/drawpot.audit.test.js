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

test('draw pot: a failing store or a bug is logged, a bad body is not (#1746)', async (t) => {
  const { handleDrawPotRequest } = require('../dist/plugins/drawpot/core/http.js');
  const log = t.mock.method(console, 'error', () => {});
  const potUrl = 'http://localhost/api/drawpot/abcdef1234';
  const failure = new Error('ENOSPC');
  const broken = async () => {
    throw failure;
  };
  const post = (url, body) =>
    handleDrawPotRequest(new Request(url, { method: 'POST', body }), broken);

  await t.test('a store that fails answers 503 and logs the reason', async () => {
    const res = await handleDrawPotRequest(new Request(potUrl), broken);
    assert.strictEqual(res.status, 503);
    assert.deepStrictEqual(await res.json(), { error: 'unavailable' });
    assert.strictEqual(log.mock.callCount(), 1);
    assert.deepStrictEqual(log.mock.calls[0].arguments, [
      '[DrawPot]',
      'view',
      'abcdef1234',
      failure,
    ]);
  });

  await t.test('creating a pot in a store that fails is logged too', async () => {
    log.mock.resetCalls();
    const res = await post(
      'http://localhost/api/drawpot',
      JSON.stringify({ title: 'T', entries: ['A'] }),
    );
    assert.strictEqual(res.status, 503);
    assert.ok(log.mock.callCount() > 0);
    assert.strictEqual(log.mock.calls[0].arguments[1], 'create');
    assert.strictEqual(log.mock.calls[0].arguments[3], failure);
  });

  await t.test('any other error of the server answers 500 and is logged', async () => {
    log.mock.resetCalls();
    const bug = new TypeError('bug');
    const request = new Request(potUrl, { method: 'DELETE' });
    Object.defineProperty(request, 'headers', {
      get() {
        throw bug;
      },
    });
    const res = await handleDrawPotRequest(request, broken);
    assert.strictEqual(res.status, 500);
    assert.deepStrictEqual(await res.json(), { error: 'unavailable' });
    assert.deepStrictEqual(log.mock.calls[0].arguments, [
      '[DrawPot]',
      'DELETE',
      '/api/drawpot/abcdef1234',
      bug,
    ]);
  });

  await t.test('a bad body is 400, a body over 64 KB is 413, neither is logged', async () => {
    log.mock.resetCalls();
    const status = async (body) => (await post(`${potUrl}/draw`, body)).status;
    assert.strictEqual(await status('{'), 400);
    assert.strictEqual(await status('null'), 400);
    assert.strictEqual(await status('"text"'), 400);
    assert.strictEqual(await status(JSON.stringify({ x: 'x'.repeat(65 * 1024) })), 413);
    assert.strictEqual(log.mock.callCount(), 0);
  });
});
