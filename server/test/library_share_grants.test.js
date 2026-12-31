const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');

const { serve } = require('@hono/node-server');
const { ShareStore } = require('../dist/plugins/share/store.js');
const { GrantStore } = require('../dist/plugins/share/grants.js');
const { HostStore } = require('../dist/plugins/share/hosts.js');
const { PullManager } = require('../dist/plugins/share/pullManager.js');

const tempDir = (t, prefix) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};

test('grant store: only a hash is stored, one grant per device', (t) => {
  const dir = tempDir(t, 'grants-');
  let now = 1000;
  const grants = new GrantStore(
    () => dir,
    () => now,
  );
  const first = grants.issue('Phone', 'device-1');
  const file = path.join(dir, 'share-grants.json');
  const stored = fs.readFileSync(file, 'utf-8');
  assert.strictEqual(stored.includes(first.secret), false);
  assert.ok(stored.includes(crypto.createHash('sha256').update(first.secret).digest('hex')));
  if (process.platform !== 'win32') assert.strictEqual(fs.statSync(file).mode & 0o777, 0o600);
  assert.deepStrictEqual(first.scopes, ['pull']);

  now = 2000;
  assert.strictEqual(grants.use(first.id, 'wrong'), null);
  assert.strictEqual(grants.list()[0].lastUsedAt, null);
  assert.strictEqual(grants.use(first.id, first.secret).lastUsedAt, 2000);

  const second = grants.issue('Phone again', 'device-1');
  assert.deepStrictEqual(
    grants.list().map((g) => g.id),
    [second.id],
  );
  assert.strictEqual(grants.use(first.id, first.secret), null);
  assert.strictEqual(second.serverId, first.serverId);
  assert.strictEqual(grants.revoke(second.id), true);
  assert.strictEqual(grants.revoke(second.id), false);
  assert.strictEqual(grants.has(second.id, 'pull'), false);
});

test('grant store: a scope this version does not know is kept and opens nothing else', (t) => {
  const dir = tempDir(t, 'grants-');
  const grants = new GrantStore(() => dir);
  const { id } = grants.issue('Phone', 'device-1');
  const file = path.join(dir, 'share-grants.json');
  const state = JSON.parse(fs.readFileSync(file, 'utf-8'));
  state.grants[0].scopes = ['process'];
  fs.writeFileSync(file, JSON.stringify(state));
  assert.strictEqual(grants.has(id, 'pull'), false);
  grants.issue('Other', 'device-2');
  assert.deepStrictEqual(grants.list()[0].scopes, ['process']);
});

test('the ids are written once, not with every question', (t) => {
  const dir = tempDir(t, 'grants-');
  for (const [file, ask] of [
    ['share-grants.json', () => new GrantStore(() => dir).serverId()],
    ['share-hosts.json', () => new HostStore(() => dir).deviceId()],
  ]) {
    const id = ask();
    const { ino, mtimeMs } = fs.statSync(path.join(dir, file));
    assert.strictEqual(ask(), id);
    const after = fs.statSync(path.join(dir, file));
    assert.deepStrictEqual([after.ino, after.mtimeMs], [ino, mtimeMs], file);
  }
});

test('grant store: a damaged file is set aside and remembers nobody', (t) => {
  const dir = tempDir(t, 'grants-');
  const file = path.join(dir, 'share-grants.json');
  fs.writeFileSync(file, '{ broken');
  const grants = new GrantStore(() => dir);
  assert.deepStrictEqual(grants.list(), []);
  assert.strictEqual(fs.readFileSync(`${file}.damaged`, 'utf-8'), '{ broken');
});

test('remembered devices: routes', async (t) => {
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const dir = tempDir(t, 'grants-routes-');
  const grants = new GrantStore(() => dir);
  const store = new ShareStore();
  const hosts = new HostStore(() => dir);
  const manager = new PullManager(hosts);
  const app = await createGalaxyServer({
    port: 3000,
    activePlugins: ['melodiq'],
    shareStore: store,
    grantStore: grants,
    pullManager: manager,
  });

  const PEER = '192.168.1.5';
  const master = { Authorization: `Bearer ${serverConfig.token}` };
  const call = (url, { headers = {}, method = 'GET', body, address = PEER } = {}) =>
    app.request(
      url,
      {
        method,
        headers: body ? { ...headers, 'Content-Type': 'application/json' } : headers,
        body: body ? JSON.stringify(body) : undefined,
      },
      { incoming: { socket: { remoteAddress: address } } },
    );
  const redeem = async (remember, deviceId = 'device-1') => {
    const opened = await call('/api/share/open', {
      method: 'POST',
      headers: master,
      body: { remember },
    });
    const { code } = await opened.json();
    const res = await call('/api/share/redeem', {
      method: 'POST',
      body: { code, name: 'Peer', deviceId },
    });
    assert.strictEqual(res.status, 200);
    return res.json();
  };
  const session = (grant, extra = {}) =>
    call('/api/share/session', {
      method: 'POST',
      body: { id: grant.id, secret: grant.secret },
      ...extra,
    });
  const bearer = (token) => ({ Authorization: `Bearer ${token}` });
  const manifest = async (token, address) =>
    (await call('/api/share/manifest', { headers: bearer(token), address })).status;

  await t.test(
    'a grant is issued only when the owner allows it and the puller can keep it',
    async () => {
      assert.strictEqual((await redeem(false)).grant, undefined);
      assert.strictEqual((await redeem(true, '')).grant, undefined);
      assert.deepStrictEqual(grants.list(), []);
      const { grant } = await redeem(true);
      assert.match(grant.secret, /^[0-9a-f]{64}$/);
      assert.deepStrictEqual(grant.scopes, ['pull']);
    },
  );

  await t.test('a grant opens the library without a code, read-only and on the LAN', async () => {
    const { grant } = await redeem(true);
    store.close();
    const res = await session(grant);
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.headers.get('cache-control'), 'no-store');
    const { token } = await res.json();
    assert.strictEqual(await manifest(token), 200);
    assert.strictEqual(await manifest(token, '192.168.1.6'), 401);
    assert.strictEqual(await manifest(token, '8.8.8.8'), 403);
    assert.strictEqual((await call('/api/songs', { headers: bearer(token) })).status, 401);
    assert.strictEqual((await call('/api/share/grants', { headers: bearer(token) })).status, 401);

    assert.strictEqual((await session(grant, { address: '8.8.8.8' })).status, 403);
    const tunnelled = await session(grant, { headers: { 'CF-Connecting-IP': '8.8.8.8' } });
    assert.strictEqual(tunnelled.status, 403);
    const host = await call('/api/share/host', { address: '8.8.8.8' });
    assert.strictEqual(host.status, 403);
  });

  await t.test('a wrong secret is refused and rate-limited per address', async () => {
    const { grant } = await redeem(true);
    const wrong = { id: grant.id, secret: 'f'.repeat(64) };
    const address = '192.168.1.99';
    for (let i = 0; i < 5; i++) {
      assert.strictEqual((await session(wrong, { address })).status, 401);
    }
    assert.strictEqual((await session(grant, { address })).status, 429);
    assert.strictEqual((await session(grant)).status, 200);
  });

  await t.test('the owner lists and revokes; a revoked device is out at once', async () => {
    const { grant, token: joined } = await redeem(true);
    const { token } = await (await session(grant)).json();
    for (const [url, method] of [
      ['/api/share/grants', 'GET'],
      [`/api/share/grants/${grant.id}`, 'DELETE'],
    ]) {
      assert.strictEqual((await call(url, { method })).status, 401, url);
    }
    const listed = await (await call('/api/share/grants', { headers: master })).json();
    assert.strictEqual(listed.grants.length, 1);
    assert.deepStrictEqual(Object.keys(listed.grants[0]).sort(), [
      'createdAt',
      'id',
      'lastUsedAt',
      'link',
      'name',
      'scopes',
    ]);
    assert.strictEqual(listed.grants[0].name, 'Peer');
    assert.strictEqual(typeof listed.grants[0].lastUsedAt, 'number');

    const url = `/api/share/grants/${grant.id}`;
    assert.strictEqual((await call(url, { method: 'DELETE', headers: master })).status, 200);
    assert.strictEqual((await call(url, { method: 'DELETE', headers: master })).status, 404);
    assert.strictEqual(await manifest(token), 401);
    assert.strictEqual(await manifest(joined), 401);
    assert.strictEqual((await session(grant)).status, 401);
  });

  await t.test('revoking also ends a share the device joined with an ordinary code', async () => {
    const { grant } = await redeem(true, 'device-2');
    const { token, grant: none } = await redeem(false, 'device-2');
    assert.strictEqual(none, undefined);
    assert.strictEqual(await manifest(token), 200);
    const url = `/api/share/grants/${grant.id}`;
    assert.strictEqual((await call(url, { method: 'DELETE', headers: master })).status, 200);
    assert.strictEqual(await manifest(token), 401);
  });

  await t.test('a code still connects where nothing can be remembered', async (t) => {
    const server = serve({ fetch: app.fetch, port: 0, hostname: '127.0.0.1' });
    await once(server, 'listening');
    t.after(() => server.close());
    const warnings = t.mock.method(console, 'warn', () => {});
    // the state "folder" is a file, so neither reading nor writing in it works
    const blocked = path.join(dir, 'not-a-folder');
    fs.writeFileSync(blocked, '');
    const unable = new PullManager(new HostStore(() => blocked));
    const { code } = store.open(true);
    const address = `127.0.0.1:${server.address().port}`;
    assert.strictEqual((await unable.connect(address, code)).connected, true);
    assert.ok(warnings.mock.callCount() > 0);
  });

  await t.test('the puller keeps the secret, connects without a code and forgets', async (t) => {
    const server = serve({ fetch: app.fetch, port: 0, hostname: '127.0.0.1' });
    await once(server, 'listening');
    t.after(() => server.close());
    const address = `127.0.0.1:${server.address().port}`;
    const lines = [];
    t.mock.method(console, 'log', (...args) => lines.push(args.join(' ')));

    const { code } = store.open(true);
    await manager.connect(address, code);
    const stored = JSON.parse(fs.readFileSync(path.join(dir, 'share-hosts.json'), 'utf-8'));
    const [{ secret, id }] = stored.hosts;
    manager.disconnect();
    store.close();

    const own = async (url, init = {}) => call(url, { headers: master, ...init });
    const listed = await (await own('/api/share/pull/hosts')).text();
    assert.strictEqual(listed.includes(secret), false);
    assert.strictEqual(JSON.parse(listed).hosts[0].id, id);

    const connected = await own('/api/share/pull/connect', {
      method: 'POST',
      body: { hostId: id },
    });
    assert.strictEqual(connected.status, 200);
    assert.strictEqual((await connected.json()).connected, true);
    assert.deepStrictEqual(await manager.list(), []);
    assert.strictEqual(lines.join('\n').includes(secret), false);

    // another server at the remembered address does not get the secret
    hosts.save({ ...hosts.get(id), id: 'somebody-else' });
    await assert.rejects(manager.connectRemembered('somebody-else'), /Another device answers/);

    for (const grant of grants.list()) grants.revoke(grant.id);
    await assert.rejects(manager.connectRemembered(id), /no longer remembers/);

    const forgotten = await own(`/api/share/pull/hosts/${id}`, { method: 'DELETE' });
    assert.strictEqual(forgotten.status, 200);
    assert.strictEqual(hosts.get(id), null);
    await assert.rejects(manager.connectRemembered(id), /not remembered/);
  });
});
