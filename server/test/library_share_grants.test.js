const test = require('node:test');
const assert = require('node:assert');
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

test('grant store: no secret, a new grant starts at pull beside the earlier one', (t) => {
  const dir = tempDir(t, 'grants-');
  let now = 1000;
  const grants = new GrantStore(
    () => dir,
    () => now,
  );
  const first = grants.issue('Phone', 'device-1');
  const file = path.join(dir, 'share-grants.json');
  const stored = fs.readFileSync(file, 'utf-8');
  assert.strictEqual(/secret/i.test(stored), false);
  if (process.platform !== 'win32') assert.strictEqual(fs.statSync(file).mode & 0o777, 0o600);
  assert.deepStrictEqual(first.scopes, ['pull']);

  grants.setScope(first.id, 'process', true);
  now = 2000;
  const second = grants.issue('Phone again', 'device-1');
  // the earlier one stays until the new pairing is confirmed
  assert.deepStrictEqual(
    grants.list().map((g) => g.id),
    [first.id, second.id],
  );
  assert.deepStrictEqual(grants.siblings(second.id), [first.id]);
  assert.strictEqual(grants.idOf('device-1'), second.id);
  assert.deepStrictEqual(second.scopes, ['pull']);
  assert.strictEqual(second.serverId, first.serverId);
  assert.strictEqual(grants.revoke(second.id), true);
  assert.strictEqual(grants.revoke(second.id), false);
  assert.strictEqual(grants.has(second.id, 'pull'), false);
});

test('files of an older version: the bearer secret and its hash go at once', (t) => {
  const dir = tempDir(t, 'grants-');
  const grantsFile = path.join(dir, 'share-grants.json');
  const hostsFile = path.join(dir, 'share-hosts.json');
  fs.writeFileSync(
    grantsFile,
    JSON.stringify({
      serverId: 'server',
      grants: [
        {
          id: 'g',
          deviceId: 'd',
          name: 'Phone',
          scopes: ['pull'],
          secretHash: 'abc',
          createdAt: 1,
        },
      ],
    }),
  );
  fs.writeFileSync(
    hostsFile,
    JSON.stringify({
      deviceId: 'd',
      hosts: [
        { id: 'h', name: 'PC', url: 'http://192.168.1.20:3000', grantId: 'g', secret: 'topsecret' },
      ],
    }),
  );
  assert.strictEqual(new GrantStore(() => dir).list().length, 1);
  const [host] = new HostStore(() => dir).list();
  assert.deepStrictEqual(host.addresses, ['192.168.1.20:47801']);
  assert.strictEqual(fs.readFileSync(grantsFile, 'utf-8').includes('abc'), false);
  assert.strictEqual(fs.readFileSync(hostsFile, 'utf-8').includes('topsecret'), false);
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
    hostLinkInfo: () => ({ port: 47801, fingerprint: 'a'.repeat(64) }),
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
  const theirs = 'b'.repeat(64);
  const redeem = async (remember, deviceId = 'device-1', fingerprint = theirs) => {
    const opened = await call('/api/share/open', {
      method: 'POST',
      headers: master,
      body: { remember },
    });
    const { code } = await opened.json();
    const res = await call('/api/share/redeem', {
      method: 'POST',
      body: { code, name: 'Peer', deviceId, fingerprint },
    });
    assert.strictEqual(res.status, 200);
    return res.json();
  };
  const bearer = (token) => ({ Authorization: `Bearer ${token}` });
  const manifest = async (token, address) =>
    (await call('/api/share/manifest', { headers: bearer(token), address })).status;

  await t.test('a grant is issued only when the owner allows it and both can pair', async () => {
    assert.strictEqual((await redeem(false)).grant, undefined);
    assert.strictEqual((await redeem(true, '')).grant, undefined);
    assert.strictEqual((await redeem(true, 'device-1', 'x')).grant, undefined);
    assert.deepStrictEqual(grants.list(), []);
    const { grant } = await redeem(true);
    assert.strictEqual(grant.secret, undefined);
    assert.strictEqual(grant.link.port, 47801);
    assert.deepStrictEqual(grant.scopes, ['pull']);
  });

  await t.test('the plain port has nothing a paired host would keep using', async () => {
    for (const [url, method] of [
      ['/api/share/host', 'GET'],
      ['/api/share/ping', 'GET'],
      ['/api/share/session', 'POST'],
      ['/api/share/link', 'POST'],
      ['/api/share/process', 'GET'],
      ['/api/share/process/requests', 'POST'],
    ]) {
      assert.strictEqual((await call(url, { method, headers: master })).status, 404, url);
    }
  });

  await t.test('the owner lists and revokes; a revoked device is out at once', async () => {
    const { grant, token: joined } = await redeem(true);
    for (const [url, method] of [
      ['/api/share/grants', 'GET'],
      [`/api/share/grants/${grant.id}`, 'DELETE'],
    ]) {
      assert.strictEqual((await call(url, { method })).status, 401, url);
    }
    const listed = await (await call('/api/share/grants', { headers: master })).json();
    assert.strictEqual(listed.grants.length, 1);
    assert.strictEqual(listed.grants[0].name, 'Peer');
    assert.strictEqual(await manifest(joined), 200);

    const url = `/api/share/grants/${grant.id}`;
    assert.strictEqual((await call(url, { method: 'DELETE', headers: master })).status, 200);
    assert.strictEqual((await call(url, { method: 'DELETE', headers: master })).status, 404);
    assert.strictEqual(await manifest(joined), 401);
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
    assert.strictEqual((await unable.connect(address, code, undefined, true)).connected, true);
    assert.ok(warnings.mock.callCount() > 0);
  });

  await t.test('an entry without a fingerprint asks to be paired again', async () => {
    const state = tempDir(t, 'old-hosts-');
    const old = new HostStore(() => state);
    old.save({ id: 'h', name: 'PC', scopes: ['pull'], linkPort: 47801 }, '127.0.0.1:47801');
    await assert.rejects(new PullManager(old).connectRemembered('h'), /Pair this device again/);
    await assert.rejects(new PullManager(old).connectRemembered('x'), /not remembered/);
  });
});
