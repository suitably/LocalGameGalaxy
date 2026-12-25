const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexumia-drawpot-'));
process.env.DRAWPOT_DIR = dir;
process.env.SECURITY_TOKEN = 'drawpot-test-token';

const { createGalaxyServer } = require('../dist/core/app.js');
const { FilePotStore } = require('../dist/plugins/drawpot/store.js');

test.after(() => fs.rmSync(dir, { recursive: true, force: true }));

const json = (method, body, headers = {}) => ({
  method,
  headers: { 'Content-Type': 'application/json', ...headers },
  body: body === undefined ? undefined : JSON.stringify(body),
});

test('draw pot plugin', async (t) => {
  const app = await createGalaxyServer({
    port: 0,
    activePlugins: ['drawpot'],
    allowedOrigins: ['https://example.org'],
  });
  const auth = { Authorization: 'Bearer drawpot-test-token' };

  await t.test('creating a pot needs the server token', async () => {
    const res = await app.request('/api/drawpot', json('POST', { title: 'T', entries: ['A'] }));
    assert.strictEqual(res.status, 401);
  });

  let pot;
  await t.test('creates a pot and stores it as a file', async () => {
    const res = await app.request(
      '/api/drawpot',
      json(
        'POST',
        {
          title: 'Teams',
          entries: ['Rot', 'Blau', 'Grün'],
          settings: { maxDrawsPerParticipant: null },
        },
        auth,
      ),
    );
    assert.strictEqual(res.status, 201);
    pot = await res.json();
    assert.ok(fs.existsSync(path.join(dir, `${pot.id}.json`)));
  });

  await t.test('draws are public, open to any origin and never repeat an entry', async () => {
    const draws = await Promise.all(
      [1, 2, 3, 4].map((i) =>
        app.request(
          `/api/drawpot/${pot.id}/draw`,
          json(
            'POST',
            { participantId: `participant-${i}` },
            { Origin: 'https://games.nexumia.de' },
          ),
        ),
      ),
    );
    assert.strictEqual(
      draws[0].headers.get('Access-Control-Allow-Origin'),
      'https://games.nexumia.de',
    );
    const ok = draws.filter((r) => r.status === 200);
    assert.strictEqual(ok.length, 3);
    const labels = await Promise.all(ok.map(async (r) => (await r.json()).draw.label));
    assert.deepStrictEqual(labels.sort(), ['Blau', 'Grün', 'Rot']);
    const empty = draws.find((r) => r.status === 409);
    assert.strictEqual((await empty.json()).error, 'empty');
  });

  await t.test('the same request id gets the same draw again (#1761)', async () => {
    const created = await app.request(
      '/api/drawpot',
      json(
        'POST',
        { title: 'T', entries: ['A', 'B', 'C'], settings: { maxDrawsPerParticipant: null } },
        auth,
      ),
    );
    const { id, adminKey } = await created.json();
    const draw = async (body) =>
      (await app.request(`/api/drawpot/${id}/draw`, json('POST', body))).json();
    const tap = { participantId: 'participant-1', requestId: 'request-1' };
    const [first, again] = await Promise.all([draw(tap), draw(tap)]);
    assert.deepStrictEqual(again.draw, first.draw);
    assert.strictEqual(again.pot.remainingCount, 2);

    const admin = (method, body) =>
      app.request(`/api/drawpot/${id}/admin`, json(method, body, { 'X-Admin-Key': adminKey }));
    await admin('POST', { action: 'close' });
    assert.deepStrictEqual((await draw(tap)).draw, first.draw);
    await admin('POST', { action: 'reopen' });

    // another tap, another participant with the same id, and an app that sends none
    const second = await draw({ ...tap, requestId: 'request-2' });
    assert.notStrictEqual(second.draw.entryId, first.draw.entryId);
    const other = await draw({ ...tap, participantId: 'participant-2' });
    assert.strictEqual(other.pot.remainingCount, 0);
    assert.strictEqual((await draw({ participantId: 'participant-1' })).error, 'empty');
    const view = await (await admin('GET')).json();
    assert.ok(view.draws.every((d) => !('requestId' in d)));
  });

  await t.test('preflight allows the admin key header', async () => {
    const res = await app.request(`/api/drawpot/${pot.id}/admin`, {
      method: 'OPTIONS',
      headers: { Origin: 'https://games.nexumia.de', 'Access-Control-Request-Method': 'GET' },
    });
    assert.match(res.headers.get('Access-Control-Allow-Headers') || '', /X-Admin-Key/i);
  });

  await t.test('host actions need the admin key; delete removes the file', async () => {
    assert.strictEqual((await app.request(`/api/drawpot/${pot.id}/admin`)).status, 403);
    const admin = await app.request(`/api/drawpot/${pot.id}/admin`, {
      headers: { 'X-Admin-Key': pot.adminKey },
    });
    assert.strictEqual((await admin.json()).drawCount, 3);
    const del = await app.request(`/api/drawpot/${pot.id}`, {
      method: 'DELETE',
      headers: { 'X-Admin-Key': pot.adminKey },
    });
    assert.strictEqual(del.status, 200);
    assert.ok(!fs.existsSync(path.join(dir, `${pot.id}.json`)));
  });
});

test('a pot refuses draws above its limit, whoever asks (#1537)', async () => {
  const { LIMITS } = require('../dist/plugins/drawpot/core/logic.js');
  const app = await createGalaxyServer({ port: 3000, activePlugins: ['drawpot'] });
  const settings = { removeDrawn: false, maxDrawsPerParticipant: null };
  const created = await app.request('/api/drawpot', {
    ...json('POST', { title: 'T', entries: ['A'], settings }),
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer drawpot-test-token' },
  });
  const { id } = await created.json();
  const draw = (participantId) =>
    app.request(`/api/drawpot/${id}/draw`, json('POST', { participantId }));
  assert.strictEqual((await draw('participant-1')).status, 200);
  const file = path.join(dir, `${id}.json`);
  const state = JSON.parse(fs.readFileSync(file, 'utf-8'));
  state.draws = Array(LIMITS.maxDraws).fill(state.draws[0]);
  fs.writeFileSync(file, JSON.stringify(state));
  const res = await draw('participant-2');
  assert.strictEqual(res.status, 409);
  assert.deepStrictEqual(await res.json(), { error: 'full' });
});

test('FilePotStore.sweep deletes expired pots only', async () => {
  const sweepDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexumia-drawpot-sweep-'));
  fs.writeFileSync(
    path.join(sweepDir, 'oldpot1.json'),
    JSON.stringify({ id: 'oldpot1', expiresAt: 10 }),
  );
  fs.writeFileSync(
    path.join(sweepDir, 'newpot1.json'),
    JSON.stringify({ id: 'newpot1', expiresAt: 1e15 }),
  );
  const store = new FilePotStore(sweepDir);
  assert.strictEqual(await store.sweep(100), 1);
  assert.deepStrictEqual(fs.readdirSync(sweepDir), ['newpot1.json']);
  fs.rmSync(sweepDir, { recursive: true, force: true });
});

test('A pot file that cannot be read is not a missing pot (#1495)', async (t) => {
  const fsp = fs.promises;
  const realReadFile = fsp.readFile;
  const realError = console.error;
  const errors = [];
  const storeDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexumia-drawpot-unreadable-'));
  const file = (id) => path.join(storeDir, `${id}.json`);
  const store = new FilePotStore(storeDir);
  console.error = (...args) => errors.push(args.join(' '));
  t.after(() => {
    fsp.readFile = realReadFile;
    console.error = realError;
    fs.rmSync(storeDir, { recursive: true, force: true });
  });

  await t.test('a read error keeps the pot in a sweep and answers 503', async () => {
    fs.writeFileSync(file('oldpot1'), JSON.stringify({ id: 'oldpot1', expiresAt: 1 }));
    fs.writeFileSync(file('livepot1'), JSON.stringify({ id: 'livepot1', expiresAt: 1000 }));
    fsp.readFile = async (target, ...rest) => {
      if (target === file('livepot1')) throw Object.assign(new Error('EIO'), { code: 'EIO' });
      return realReadFile(target, ...rest);
    };
    assert.strictEqual(await store.sweep(100), 1);
    assert.deepStrictEqual(fs.readdirSync(storeDir), ['livepot1.json']);
    assert.match(errors.join('\n'), /Cannot read pot livepot1: EIO/);

    const { handleDrawPotRequest } = require('../dist/plugins/drawpot/core/http.js');
    const request = new Request('http://x/api/drawpot/livepot1');
    const res = await handleDrawPotRequest(request, store.executor);
    assert.strictEqual(res.status, 503);
    assert.deepStrictEqual(await res.json(), { error: 'unavailable' });
    fsp.readFile = realReadFile;
  });

  await t.test('a damaged file goes only when a pot of its age has expired', async () => {
    fs.writeFileSync(file('badpot1'), '{"id":"bad');
    const day = 24 * 60 * 60 * 1000;
    fs.writeFileSync(file('livepot1'), JSON.stringify({ expiresAt: Date.now() + 100 * day }));
    assert.strictEqual(await store.sweep(Date.now() + 59 * day), 0);
    assert.strictEqual(await store.sweep(Date.now() + 61 * day), 1);
    assert.deepStrictEqual(fs.readdirSync(storeDir), ['livepot1.json']);
  });

  await t.test('a pot without a file is still not found', async () => {
    const res = await store.executor('nopot123', { op: 'view' });
    assert.strictEqual(res.status, 404);
  });
});
