const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const https = require('node:https');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');

const { checkCode } = require('../dist/core/hostLink/checkCode');
const { entryState, CONFIRM_WITHIN_MS } = require('../dist/core/hostLink/entryState');
const { loadHostIdentity } = require('../dist/core/hostLink/identity');
const { TrustStore } = require('../dist/core/hostLink/trustStore');

const CODE = /^([2-9A-HJ-NP-Z]{4}-){2}[2-9A-HJ-NP-Z]{4}$/;

const tempDir = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'host-pairing-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};

const freePort = () =>
  new Promise((resolve) => {
    const probe = net.createServer().listen(0, () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

/** A real server process with its own state folder and master token. */
async function startOnce(t, env) {
  const dir = tempDir(t);
  fs.writeFileSync(path.join(dir, 'config.json'), '{}');
  const port = await freePort();
  const linkPort = await freePort();
  const token = crypto.randomBytes(16).toString('hex');
  const childEnv = {
    ...process.env,
    CONFIG_PATH: path.join(dir, 'config.json'),
    PORT: String(port),
    TOKEN: token,
    PLUGINS: 'tabletop',
    HOST_LINK_PORT: String(linkPort),
    ROOM_LISTENER: 'off',
    CI: 'true',
    ...env,
  };
  if (!('HOST_LINK' in env)) delete childEnv.HOST_LINK;
  const child = spawn(process.execPath, [path.join(__dirname, '../dist/index.js')], {
    cwd: dir,
    env: childEnv,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let output = '';
  t.after(() => child.kill());
  await new Promise((resolve, reject) => {
    const read = (chunk) => {
      output += chunk;
      if (output.includes('ENABLE_TUNNEL=true')) resolve();
    };
    child.stdout.on('data', read);
    child.stderr.on('data', read);
    child.on('exit', () => reject(new Error(`server ended:\n${output}`)));
  });
  const url = `http://127.0.0.1:${port}`;

  /** A call of this server's owner. */
  const owner = async (route, body, method = body ? 'POST' : 'GET') => {
    const res = await fetch(`${url}${route}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });
    return { status: res.status, body: await res.json() };
  };
  const devices = async () => (await owner('/api/share/grants')).body.grants;
  const hosts = async () => (await owner('/api/share/pull/hosts')).body.hosts;
  return { dir, port, linkPort, url, owner, devices, hosts, output: () => output };
}

/**
 * A port found free can be taken again before the server opens it, by another test file running
 * at the same time: then the start is repeated with other ports.
 */
async function startServer(t, env = {}) {
  // a test that sets the port or switches it off takes what it gets
  const own = !('HOST_LINK' in env) && !('HOST_LINK_PORT' in env);
  for (let attempt = 1; ; attempt++) {
    try {
      const server = await startOnce(t, env);
      if (!own || server.output().includes(`TCP ${server.linkPort} (TLS)`)) return server;
      throw new Error(`port ${server.linkPort} was taken:\n${server.output()}`);
    } catch (e) {
      if (attempt === 3) throw e;
    }
  }
}

const identityOf = (server) => loadHostIdentity(server.dir);
const trustOf = (server) => new TrustStore(() => server.dir);

/** `GET /api/host-link/whoami` of `server` with the identity of `caller`. */
const whoami = (server, caller) =>
  new Promise((resolve, reject) => {
    const { key, cert } = identityOf(caller);
    https
      .get(
        {
          host: '127.0.0.1',
          port: server.linkPort,
          path: '/api/host-link/whoami',
          agent: false,
          ca: identityOf(server).cert,
          checkServerIdentity: () => undefined,
          key,
          cert,
        },
        (res) => {
          let text = '';
          res.on('data', (chunk) => (text += chunk));
          res.on('end', () => resolve({ status: res.statusCode, body: JSON.parse(text) }));
        },
      )
      .on('error', reject);
  });

/** `b` enters the code `a` shows, remembered; `at` is where `b` finds `a`. */
async function pair(a, b, at = a.url) {
  const { body } = await a.owner('/api/share/open', { remember: true });
  const connected = await b.owner('/api/share/pull/connect', {
    address: at,
    code: body.code,
    remember: true,
  });
  assert.equal(connected.status, 200, JSON.stringify(connected.body));
}

const confirm = (server, device, check = device.link.check) =>
  server.owner(`/api/share/grants/${device.id}/confirm`, { check });

test('pairing: the same check code on both, trusted only once it is confirmed', async (t) => {
  const [a, b] = [await startServer(t), await startServer(t)];
  await pair(a, b);
  const [device] = await a.devices();
  const [host] = await b.hosts();
  assert.equal(device.link.state, 'pending');
  assert.match(device.link.check, CODE);
  assert.deepEqual(host.link, { state: 'pending', check: device.link.check });
  // each stored the other's key, with the grant's name and scopes, for one direction only
  const [atA] = trustOf(a).list();
  const [atB] = trustOf(b).list();
  assert.deepEqual(
    [atA.fingerprint, atA.role, atA.name, atA.scopes],
    [identityOf(b).fingerprint, 'caller', device.name, ['pull']],
  );
  assert.deepEqual([atB.fingerprint, atB.role], [identityOf(a).fingerprint, 'host']);
  assert.equal((await whoami(a, b)).status, 403);

  // only the code that was shown confirms, and only the owner
  assert.equal((await confirm(a, device, 'AAAA-AAAA-AAAA')).status, 409);
  const open = await fetch(`${a.url}/api/share/grants/${device.id}/confirm`, { method: 'POST' });
  assert.equal(open.status, 401);
  assert.equal((await confirm(a, device)).status, 200);

  const seen = await whoami(a, b);
  assert.equal(seen.status, 200);
  assert.deepEqual(seen.body.caller, {
    fingerprint: identityOf(b).fingerprint,
    name: device.name,
    scopes: ['pull'],
  });
  assert.equal((await a.devices())[0].link.state, 'confirmed');
  // the other side never confirms by itself: its user compares the code too
  assert.equal((await b.hosts())[0].link.state, 'pending');
  // and until then it is not used: nothing is read from it
  const early = await b.owner('/api/share/pull/connect', { hostId: host.id });
  assert.equal(early.status, 400);
  assert.match(early.body.error, /confirm it on this device/);
  const route = `/api/share/pull/hosts/${host.id}/confirm`;
  assert.equal((await b.owner(route, { check: 'AAAA-AAAA-AAAA' })).status, 409);
  assert.equal((await b.owner(route, { check: host.link.check })).status, 200);
  assert.equal((await b.hosts())[0].link.state, 'confirmed');
  // the pin gives the granting host no right on the other one
  assert.equal((await whoami(b, a)).status, 403);

  // a scope changes on the grant and the fingerprint together
  await a.owner(`/api/share/grants/${device.id}`, { process: true }, 'PUT');
  assert.deepEqual(trustOf(a).list()[0].scopes, ['pull', 'process']);
  assert.deepEqual((await whoami(a, b)).body.caller.scopes, ['pull', 'process']);

  // revoking takes both away
  await a.owner(`/api/share/grants/${device.id}`, undefined, 'DELETE');
  assert.deepEqual(await a.devices(), []);
  assert.deepEqual(trustOf(a).list(), []);
  assert.equal((await whoami(a, b)).status, 403);

  // forgetting on the other side removes the pin with the secret
  await b.owner(`/api/share/pull/hosts/${host.id}`, undefined, 'DELETE');
  assert.deepEqual(trustOf(b).list(), []);
});

test('pairing: refused on the granting host, the other one drops its pin', async (t) => {
  const [a, b] = [await startServer(t), await startServer(t)];
  await pair(a, b);
  const [device] = await a.devices();
  // "does not match" is the removal of the device
  await a.owner(`/api/share/grants/${device.id}`, undefined, 'DELETE');
  assert.deepEqual(trustOf(a).list(), []);
  assert.equal((await whoami(a, b)).status, 403);
  assert.equal((await confirm(a, device)).status, 409);
  assert.deepEqual((await b.hosts())[0].link, { state: 'none' });
  assert.deepEqual(trustOf(b).list(), []);
});

test('pairing: an unconfirmed entry lapses, and pairing again needs no removal', async (t) => {
  const [a, b] = [await startServer(t), await startServer(t)];
  await pair(a, b);
  const [late] = await a.devices();
  const file = path.join(a.dir, 'host-link-trust.json');
  const stored = JSON.parse(fs.readFileSync(file, 'utf-8'));
  assert.ok(stored.hosts[0].pending.until - Date.now() <= CONFIRM_WITHIN_MS);
  stored.hosts[0].pending.until = Date.now() - 1;
  fs.writeFileSync(file, JSON.stringify(stored));

  assert.equal((await confirm(a, late)).status, 409);
  assert.equal((await whoami(a, b)).status, 403);
  // the grant stays and works as before, without an encrypted connection
  assert.deepEqual((await a.devices())[0].link, { state: 'none' });
  assert.deepEqual((await b.hosts())[0].link, { state: 'none' });

  await pair(a, b);
  const [device, ...rest] = await a.devices();
  assert.equal(rest.length, 0);
  assert.equal(trustOf(a).list().length, 1);
  assert.equal((await confirm(a, device)).status, 200);
  assert.equal((await whoami(a, b)).status, 200);
});

test('pairing: a host without the port is not remembered', async (t) => {
  const [a, b] = [await startServer(t), await startServer(t, { HOST_LINK: 'off' })];
  await pair(a, b);
  assert.deepEqual(await a.devices(), []);
  assert.deepEqual(await b.hosts(), []);
  assert.equal(fs.existsSync(path.join(a.dir, 'host-link-trust.json')), false);
  // the one-time share itself works as ever, on the plain port
  assert.equal((await b.owner('/api/share/pull/manifest')).status, 200);
});

/**
 * Somebody in the middle of the plain connection from `b` to `a`, who puts an own key in place of
 * each fingerprint. It passes on only the redeeming of the code.
 */
async function interceptor(t, target) {
  const fake = () => crypto.randomBytes(32).toString('hex');
  const proxy = http.createServer(async (req, res) => {
    // the later question about the confirmation gets no answer: the pin stays as it is
    if (req.method !== 'POST') return res.writeHead(404).end();
    const sent = JSON.parse(Buffer.concat(await req.toArray()).toString());
    const answer = await fetch(`${target}/api/share/redeem`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...sent, fingerprint: fake() }),
    });
    const value = await answer.json();
    value.grant.link.fingerprint = fake();
    res.writeHead(answer.status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(value));
  });
  await new Promise((resolve) => proxy.listen(0, '127.0.0.1', resolve));
  t.after(() => proxy.close());
  return `http://127.0.0.1:${proxy.address().port}`;
}

test('pairing: a fingerprint swapped on the way shows as two different codes', async (t) => {
  const [a, b] = [await startServer(t), await startServer(t)];
  await pair(a, b, await interceptor(t, a.url));
  const [device] = await a.devices();
  const [host] = await b.hosts();
  assert.match(device.link.check, CODE);
  assert.match(host.link.check, CODE);
  assert.notEqual(device.link.check, host.link.check);
});

/** A share whose answer carries `grant`, whatever the code was opened with. */
async function forger(t, grant) {
  const server = http.createServer(async (req, res) => {
    await req.toArray();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ token: 't', expiresAt: Date.now() + 60_000, grant }));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  return `127.0.0.1:${server.address().port}`;
}

test('pairing: a share alone never makes a paired host, and never replaces a pin', async (t) => {
  const [a, b] = [await startServer(t), await startServer(t)];
  const grant = {
    serverId: 'friend',
    name: 'Friend',
    scopes: ['pull'],
    link: { fingerprint: 'f'.repeat(64), nonce: '0'.repeat(32), port: 47801 },
  };
  const connect = (address, remember) =>
    b.owner('/api/share/pull/connect', { address, code: 'x', remember });

  // this user did not ask to remember the other device
  assert.equal((await connect(await forger(t, grant), false)).status, 200);
  assert.deepEqual(await b.hosts(), []);
  assert.deepEqual(trustOf(b).list(), []);

  await pair(a, b);
  const [host] = await b.hosts();
  const before = trustOf(b).list();
  for (const clash of [
    // the id of a pinned host with another key, and a pinned key under another id
    { ...grant, serverId: host.id },
    { ...grant, link: { ...grant.link, fingerprint: identityOf(a).fingerprint } },
  ]) {
    const answer = await connect(await forger(t, clash), true);
    assert.equal(answer.body.clash, true);
    assert.deepEqual(trustOf(b).list(), before);
    assert.deepEqual(await b.hosts().then((list) => list.map((h) => h.url)), [host.url]);
  }
});

test('the check code', async () => {
  const input = { granter: 'a'.repeat(64), grantee: 'b'.repeat(64), nonce: '0'.repeat(32) };
  const code = await checkCode(input);
  assert.match(code, CODE);
  assert.equal(await checkCode(input), code);
  for (const changed of [
    { granter: 'c'.repeat(64) },
    { grantee: 'c'.repeat(64) },
    { nonce: '1'.repeat(32) },
    { granter: input.grantee, grantee: input.granter },
  ]) {
    assert.notEqual(await checkCode({ ...input, ...changed }), code);
  }
});

test('the states of an entry', () => {
  const pending = { check: 'X', until: 100 };
  assert.equal(entryState({}, 1000), 'confirmed');
  assert.equal(entryState({ pending }, 99), 'pending');
  assert.equal(entryState({ pending }, 100), 'expired');
});

test('the trust store keeps both directions apart', async (t) => {
  const dir = tempDir(t);
  let now = 0;
  const store = new TrustStore(
    () => dir,
    () => now,
  );
  const fingerprint = 'a'.repeat(64);
  const entry = { fingerprint, name: 'One', scopes: ['pull'] };
  await store.add({ ...entry, role: 'host', ref: 'h' });
  assert.equal(store.find(fingerprint), null);
  await store.add({ ...entry, ref: 'g', pending: { check: 'X', until: 100 } });
  assert.equal(store.list().length, 2);
  assert.equal(store.find(fingerprint), null);
  assert.equal(await store.confirm('caller', 'g', 'Y'), false);
  now = 100;
  assert.equal(store.byRef('caller', 'g'), null);
  assert.equal(await store.confirm('caller', 'g', 'X'), false);
  now = 99;
  assert.equal(await store.confirm('caller', 'g', 'X'), true);
  assert.equal(store.find(fingerprint).ref, 'g');
  await store.removeByRef('caller', 'g');
  assert.deepEqual(
    store.list().map((h) => h.role),
    ['host'],
  );

  // a pending state that cannot be read must not count as confirmed
  const file = path.join(dir, 'host-link-trust.json');
  fs.writeFileSync(file, JSON.stringify({ hosts: [{ ...entry, createdAt: 0, pending: true }] }));
  assert.equal(store.find(fingerprint), null);
});
