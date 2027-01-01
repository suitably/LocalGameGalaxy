/** One test per finding of the security review of the host link (pull 2552). */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const tls = require('node:tls');

const { linkFetch } = require('../dist/core/hostLink/client');
const { createHostLinkApp } = require('../dist/core/hostLink/app');
const { loadHostIdentity } = require('../dist/core/hostLink/identity');
const { startHostLink } = require('../dist/core/hostLink/listener');
const { TrustStore } = require('../dist/core/hostLink/trustStore');
const { GrantStore } = require('../dist/plugins/share/grants');
const { HostPairing } = require('../dist/plugins/share/pairing');
const { stageFile } = require('../dist/plugins/share/pullClient');
const { namesOnlyOwnFiles } = require('../dist/plugins/share/process/songPaths');
const { importSong } = require('../dist/plugins/share/process/importSong');
const { ProcessService } = require('../dist/plugins/share/process/service');
const { ProcessRecords } = require('../dist/plugins/share/process/records');
const { readCapped, readCappedJson } = require('../dist/utils/cappedBody');

const tempDir = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'host-review-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};

/** Two identities and the TLS port of the first with `routes`, trusting the second. */
async function linked(t, { routes, options, trusted = true } = {}) {
  const dir = tempDir(t);
  const [own, peer] = [path.join(dir, 'own'), path.join(dir, 'peer')];
  fs.mkdirSync(own);
  fs.mkdirSync(peer);
  const identity = loadHostIdentity(own);
  const other = loadHostIdentity(peer);
  const trust = new TrustStore(() => own);
  if (trusted) {
    await trust.add({ fingerprint: other.fingerprint, name: 'B', scopes: ['pull'], ref: 'g' });
  }
  const app = createHostLinkApp(
    trust,
    async () => ({}),
    () => ({ name: 'B', scopes: ['pull'] }),
    routes,
  );
  const link = await startHostLink(app, identity, 0, {
    isKnown: (fingerprint) => trust.find(fingerprint) !== null,
    ...options,
  });
  t.after(() => link.close());
  const target = {
    address: `127.0.0.1:${link.port}`,
    fingerprint: identity.fingerprint,
    identity: other,
  };
  return { trust, link, target, other, serverCert: identity.cert };
}

/** A bare TLS client that trusts exactly the server's self-signed certificate. */
const connect = (port, identity, serverCert) =>
  new Promise((resolve, reject) => {
    const socket = tls.connect(
      {
        port,
        host: '127.0.0.1',
        key: identity.key,
        cert: identity.cert,
        ca: serverCert,
        checkServerIdentity: () => undefined, // no host name in it
      },
      () => resolve(socket),
    );
    socket.on('error', reject);
  });
const closedWithin = (socket, ms) =>
  new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), ms);
    socket.once('close', () => {
      clearTimeout(timer);
      resolve(true);
    });
    socket.resume();
  });

test('1: a status the client cannot pass on is an error, not a crash', async (t) => {
  const dir = tempDir(t);
  const identity = loadHostIdentity(dir);
  let status = 205;
  const server = https.createServer({ key: identity.key, cert: identity.cert }, (_req, res) => {
    res.writeHead(status);
    res.end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const target = {
    address: `127.0.0.1:${server.address().port}`,
    fingerprint: identity.fingerprint,
    identity,
  };
  const empty = await linkFetch(target, '/x');
  assert.deepEqual([empty.status, empty.body], [205, null]);
  status = 999;
  await assert.rejects(linkFetch(target, '/x'), TypeError);
});

test('4: an answer is never read or written beyond its limit', async (t) => {
  const chunked = () =>
    new Response(
      new ReadableStream({
        pull(controller) {
          controller.enqueue(new Uint8Array(1024));
        },
      }),
    );
  assert.equal(await readCapped(chunked(), 4096), null);
  assert.equal(await readCappedJson(chunked(), 4096), null);
  assert.deepEqual(await readCappedJson(new Response('{"a":1}'), 4096), { a: 1 });

  const target = path.join(tempDir(t), 'a.mp3');
  const share = { fetch: async () => chunked() };
  const file = { name: 'a.mp3', size: 100, sha256: '0'.repeat(64) };
  await assert.rejects(
    stageFile(share, { kind: 'song', id: 'x' }, file, target),
    /larger than announced/,
  );
  assert.deepEqual(fs.readdirSync(path.dirname(target)), []);
});

test('5: a body on the TLS port is limited, a file to process by its own size', async (t) => {
  const { target } = await linked(t, {
    routes: (app) => {
      app.all('*', async (c) => c.text(String((await c.req.arrayBuffer()).byteLength)));
    },
  });
  const body = 'x'.repeat(6 * 1024 * 1024);
  const send = (url) =>
    linkFetch(target, url, {
      method: 'PUT',
      body,
      headers: { 'Content-Length': String(body.length) },
    });
  assert.equal((await send('/api/share/process/requests')).status, 413);
  assert.equal((await send('/api/share/process/requests/1/files')).status, 200);
});

test('7: revoking cuts what is being sent at that moment', async (t) => {
  const { trust, target, other } = await linked(t, {
    routes: (app) =>
      app.get('/endless', () => new Response(new ReadableStream({ start: () => {} }))),
  });
  const res = await linkFetch(target, '/endless');
  const reading = res.text();
  await trust.revoke(other.fingerprint);
  await assert.rejects(reading);
});

test('7: a request that outlives its right does nothing', async (t) => {
  const dir = tempDir(t);
  const service = new ProcessService({
    records: new ProcessRecords(() => dir),
    isInstalled: async () => true,
  });
  const body = { recording: 'a.mp3', files: [{ name: 'a.mp3', size: 1, sha256: '0' }] };
  await assert.rejects(
    service.create('g', body, () => false),
    /any more/,
  );
  await assert.rejects(
    service.start('g', 'x', () => false),
    /any more/,
  );
});

test('8: a picture of another library cannot run scripts here', async () => {
  const { Hono } = require('hono');
  const { serverConfig } = require('../dist/config');
  const { registerRemoteLibrary } = require('../dist/plugins/share/remote/routes');
  const app = new Hono();
  const library = { openFile: async () => new Response('<svg/>') };
  registerRemoteLibrary(app, library, {});
  const res = await app.request('/media?remote=h&song=s&path=c.svg', {
    headers: { Authorization: `Bearer ${serverConfig.token}` },
  });
  assert.equal(res.headers.get('content-type'), 'image/svg+xml');
  assert.match(res.headers.get('content-security-policy'), /sandbox/);
});

test('9: an id alone neither evicts a device nor inherits its rights', async (t) => {
  const dir = tempDir(t);
  const grants = new GrantStore(() => dir);
  const trust = new TrustStore(() => dir);
  const pairing = new HostPairing(grants, trust, () => ({
    port: 1,
    fingerprint: 'a'.repeat(64),
  }));
  const pair = async (fingerprint) => {
    const grant = grants.issue('Phone', 'device-1');
    await pairing.offer({ id: grant.id, name: 'Phone', scopes: grant.scopes }, fingerprint);
    await pairing.dropUnconfirmed(grant.id);
    return grant.id;
  };
  const check = (id) => pairing.status('caller', id).check;
  const theirs = 'b'.repeat(64);

  const first = await pair(theirs);
  assert.deepEqual(await pairing.confirm(first, check(first)), []);
  await pairing.setScope(first, 'process', true);

  // somebody with a code sends the same id, with another key or with the victim's
  for (const fingerprint of ['c'.repeat(64), theirs]) {
    const attempt = await pair(fingerprint);
    assert.deepEqual(grants.get(attempt).scopes, ['pull']);
    assert.equal(trust.find(theirs).ref, first);
    assert.equal(grants.has(first, 'process'), true);
  }

  // confirmed with the same key: the owner's choice goes over, the old grant goes
  const again = await pair(theirs);
  assert.deepEqual(await pairing.confirm(again, check(again)), [first]);
  assert.deepEqual(trust.find(theirs).scopes, ['pull', 'process']);
  assert.deepEqual(
    grants.list().map((g) => g.id),
    [again],
  );

  // confirmed with another key: it starts at pull
  const renewed = await pair('d'.repeat(64));
  await pairing.confirm(renewed, check(renewed));
  assert.deepEqual(grants.get(renewed).scopes, ['pull']);
  assert.equal(trust.find(theirs), null);
});

test('10: a stranger cannot hold connections, a paired host can', async (t) => {
  const { link, other, serverCert } = await linked(t, { options: { unknownMs: 300 } });
  const known = await connect(link.port, other, serverCert);
  const strangerDir = tempDir(t);
  const stranger = loadHostIdentity(strangerDir);
  const idle = await connect(link.port, stranger, serverCert);
  assert.equal(await closedWithin(idle, 2000), true);
  assert.equal(await closedWithin(known, 600), false);
  known.destroy();

  const many = [];
  for (let i = 0; i < 8; i++) many.push(await connect(link.port, stranger, serverCert));
  const ninth = await connect(link.port, stranger, serverCert);
  assert.equal(await closedWithin(ninth, 200), true);
  many.forEach((s) => s.destroy());
});

test('an uploaded .txt cannot name a file outside its folder', async (t) => {
  assert.equal(namesOnlyOwnFiles('#MP3:a.mp3\n#COVER:c.jpg\n#VIDEO:v=dQw4w9WgXcQ\n'), true);
  assert.equal(namesOnlyOwnFiles('#VIDEO:https://example.org/v.mp4\n'), true);
  for (const line of [
    '#VOCALS:../secret.mp3',
    '#INSTRUMENTAL:/etc/passwd',
    '#cover : "..\\\\x.png"',
    '#BACKGROUND:C:secret.png',
    '#ORIGINAL:sub/a.mp3',
    '#AUDIO:..',
  ]) {
    assert.equal(namesOnlyOwnFiles(`#MP3:a.mp3\r\n${line}\r\n`), false, line);
  }
  const staging = tempDir(t);
  fs.writeFileSync(path.join(staging, 's.txt'), '#MP3:a.mp3\n#VOCALS:../../config.json\n');
  const result = await importSong(tempDir(t), staging, { txtFile: 's.txt', recording: 'a.mp3' });
  assert.match(result, /outside its folder/);
});
