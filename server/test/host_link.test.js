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
const tls = require('node:tls');

const { selfSignedCertificate, keyFingerprint } = require('../dist/core/hostLink/certificate');
const { loadHostIdentity } = require('../dist/core/hostLink/identity');
const { hostLinkPort } = require('../dist/core/hostLink/settings');
const { TrustStore } = require('../dist/core/hostLink/trustStore');

const DAY = 24 * 60 * 60 * 1000;
const tempDir = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'host-link-'));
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

const get = (lib, port, route, options = {}) =>
  new Promise((resolve, reject) => {
    const request = lib.get(
      { host: '127.0.0.1', port, path: route, agent: false, ...options },
      (res) => {
        let body = '';
        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => resolve({ status: res.statusCode, body }));
      },
    );
    request.on('error', reject);
  });

/**
 * TLS options of a calling host: it trusts exactly the certificate of the host it calls, whose names
 * say nothing, and shows `identity` as its own.
 */
const asHost = (server, identity) => ({
  ca: identityOf(server).cert,
  checkServerIdentity: () => undefined,
  ...(identity ? { key: identity.key, cert: identity.cert } : {}),
});

/** A call to the host link of `server`. */
const call = (server, identity, route = '/api/host-link/whoami', options = {}) =>
  get(https, server.linkPort, route, { ...asHost(server, identity), ...options });

/** A real server process with its own state folder. */
async function startOnce(t, env) {
  const dir = tempDir(t);
  fs.writeFileSync(path.join(dir, 'config.json'), '{}');
  const port = await freePort();
  const linkPort = await freePort();
  const childEnv = {
    ...process.env,
    CONFIG_PATH: path.join(dir, 'config.json'),
    PORT: String(port),
    PLUGINS: 'relay',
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
      // the last line of the start banner
      if (output.includes('ENABLE_TUNNEL=true')) resolve();
    };
    child.stdout.on('data', read);
    child.stderr.on('data', read);
    child.on('exit', () => reject(new Error(`server ended:\n${output}`)));
  });
  return { dir, port, linkPort, output: () => output };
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

const trustOf = (server) => new TrustStore(() => server.dir);
const identityOf = (server) => loadHostIdentity(server.dir);
const infoOf = async (server) => JSON.parse((await get(http, server.port, '/api/info')).body);

test('two servers: only a paired host gets in', async (t) => {
  const [a, b] = [await startServer(t), await startServer(t)];
  const caller = identityOf(a);
  const info = await infoOf(b);
  assert.equal(info.hostLink.port, b.linkPort);
  assert.equal(info.hostLink.fingerprint, identityOf(b).fingerprint);
  assert.notEqual(info.hostLink.fingerprint, caller.fingerprint);

  assert.equal((await call(b, null)).status, 401);
  assert.equal((await call(b, caller)).status, 403);

  await trustOf(b).add({ fingerprint: caller.fingerprint, name: 'Laptop', scopes: ['pull'] });
  const known = await call(b, caller);
  assert.equal(known.status, 200);
  const { caller: who, host } = JSON.parse(known.body);
  assert.deepEqual(who, { fingerprint: caller.fingerprint, name: 'Laptop', scopes: ['pull'] });
  assert.deepEqual(host.capabilities, { aiTools: false });
  assert.ok(trustOf(b).find(caller.fingerprint).lastUsedAt);
  // trust goes one way: b is not known to a
  assert.equal((await call(a, identityOf(b))).status, 403);

  // only this route, and only TLS 1.3
  assert.equal((await call(b, caller, '/api/info')).status, 404);
  await assert.rejects(call(b, caller, undefined, { maxVersion: 'TLSv1.2' }));

  // the same key in a new certificate
  const renewed = loadHostIdentity(a.dir, Date.now() + 600 * DAY);
  assert.notEqual(renewed.cert, caller.cert);
  assert.equal(renewed.fingerprint, caller.fingerprint);
  assert.equal((await call(b, renewed)).status, 200);

  // the plain port has no new route and asks for no certificate
  assert.equal((await get(http, b.port, '/api/host-link/whoami')).status, 404);
  assert.equal((await get(http, b.port, '/health')).status, 200);
  // the private key never reaches the log
  const keyBody = identityOf(b).key.split('\n')[1];
  assert.ok(keyBody.length > 40);
  assert.ok(!b.output().includes(keyBody));

  await trustOf(b).revoke(caller.fingerprint);
  assert.equal((await call(b, caller)).status, 403);
});

test('a resumed TLS session is refused as soon as the host is revoked', async (t) => {
  const [a, b] = [await startServer(t), await startServer(t)];
  const caller = identityOf(a);
  await trustOf(b).add({ fingerprint: caller.fingerprint, name: 'Laptop', scopes: [] });

  const request = (session) =>
    new Promise((resolve, reject) => {
      let ticket;
      let answer = '';
      const socket = tls.connect(
        {
          host: '127.0.0.1',
          port: b.linkPort,
          ...asHost(b, caller),
          session,
        },
        () =>
          socket.write(
            'GET /api/host-link/whoami HTTP/1.1\r\nHost: x\r\nConnection: close\r\n\r\n',
          ),
      );
      socket.on('session', (value) => (ticket = value));
      socket.on('data', (chunk) => (answer += chunk));
      socket.on('end', () =>
        resolve({ status: Number(answer.split(' ')[1]), ticket, reused: socket.isSessionReused() }),
      );
      socket.on('error', reject);
    });

  const first = await request();
  assert.equal(first.status, 200);
  const second = await request(first.ticket);
  assert.deepEqual([second.reused, second.status], [true, 200]);
  await trustOf(b).revoke(caller.fingerprint);
  assert.equal((await request(second.ticket)).status, 403);
});

test('HOST_LINK=off opens no port and makes no identity', async (t) => {
  const server = await startServer(t, { HOST_LINK: 'off' });
  assert.equal((await infoOf(server)).hostLink, undefined);
  await assert.rejects(get(https, server.linkPort, '/'), { code: 'ECONNREFUSED' });
  assert.equal(fs.existsSync(path.join(server.dir, 'host-link-identity.json')), false);
});

test('a taken port does not stop the server', async (t) => {
  const blocker = net.createServer();
  await new Promise((resolve) => blocker.listen(0, resolve));
  t.after(() => blocker.close());
  const server = await startServer(t, { HOST_LINK_PORT: String(blocker.address().port) });
  assert.equal((await get(http, server.port, '/health')).status, 200);
  assert.equal((await infoOf(server)).hostLink, undefined);
  assert.match(server.output(), /\[HostLink\] Port \d+ for paired hosts is not open/);
});

test('the port setting', () => {
  assert.equal(hostLinkPort({}), 47801);
  assert.equal(hostLinkPort({ HOST_LINK_PORT: '5000' }), 5000);
  assert.equal(hostLinkPort({ HOST_LINK_PORT: 'x' }), 47801);
  assert.equal(hostLinkPort({ HOST_LINK: 'off', HOST_LINK_PORT: '5000' }), null);
});

test('the certificate is valid X.509 signed with its own key', () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  for (const year of [2030, 2060]) {
    const cert = new crypto.X509Certificate(
      selfSignedCertificate(privateKey, {
        notBefore: new Date('2026-01-01T00:00:00Z'),
        notAfter: new Date(`${year}-06-01T12:30:00Z`),
      }),
    );
    assert.ok(cert.verify(publicKey));
    assert.ok(cert.checkPrivateKey(privateKey));
    assert.equal(cert.ca, false);
    assert.equal(new Date(cert.validTo).toISOString(), `${year}-06-01T12:30:00.000Z`);
    assert.equal(keyFingerprint(cert.publicKey), keyFingerprint(publicKey));
  }
});

test('the identity stays, is private and is never replaced when damaged', (t) => {
  const dir = tempDir(t);
  const file = path.join(dir, 'host-link-identity.json');
  const first = loadHostIdentity(dir);
  assert.deepEqual(loadHostIdentity(dir), first);
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);

  // a certificate that does not fit the key, or is from the future, is made again
  const stored = JSON.parse(fs.readFileSync(file, 'utf-8'));
  fs.writeFileSync(file, JSON.stringify({ key: stored.key, cert: 'nonsense' }));
  assert.equal(loadHostIdentity(dir).fingerprint, first.fingerprint);
  const early = loadHostIdentity(dir, Date.now() - 100 * DAY);
  assert.ok(Date.parse(new crypto.X509Certificate(early.cert).validFrom) < Date.now() - 99 * DAY);

  fs.writeFileSync(file, '{"key":"secret, cut off');
  assert.throws(
    () => loadHostIdentity(dir),
    (e) => /cannot be used/.test(e.message) && !/secret/.test(e.message),
  );
  assert.match(fs.readFileSync(file, 'utf-8'), /secret/);
});

test('the trust store adds, lists, touches and revokes', async (t) => {
  const dir = tempDir(t);
  let now = 1_000_000;
  const store = new TrustStore(
    () => dir,
    () => now,
  );
  const [one, two] = ['a'.repeat(64), 'b'.repeat(64)];
  assert.deepEqual(store.list(), []);
  await Promise.all([
    store.add({ fingerprint: one, name: 'One', scopes: ['pull'] }),
    store.add({ fingerprint: two, name: 'Two', scopes: [] }),
  ]);
  assert.equal(store.list().length, 2);
  await assert.rejects(store.add({ fingerprint: 'short', name: 'x', scopes: [] }));

  await store.touch(one);
  now += 1000;
  await store.touch(one);
  assert.equal(store.find(one).lastUsedAt, 1_000_000);
  now += 60_000;
  await store.touch(one);
  assert.equal(store.find(one).lastUsedAt, 1_061_000);

  assert.equal(await store.revoke(one), true);
  assert.equal(await store.revoke(one), false);
  await store.touch(one);
  assert.equal(store.find(one), null);
  assert.deepEqual(
    store.list().map((h) => h.name),
    ['Two'],
  );
});
