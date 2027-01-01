const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');

const { freePort, pairHosts, pairingOf } = require('../test-support/paired-hosts.cjs');
const { linkFetch } = require('../dist/core/hostLink/client.js');
const { linkAddress } = require('../dist/core/hostLink/address.js');
const { createHostLinkApp } = require('../dist/core/hostLink/app.js');
const { loadHostIdentity } = require('../dist/core/hostLink/identity.js');
const { TrustStore } = require('../dist/core/hostLink/trustStore.js');
const { registerShareLinkRoutes } = require('../dist/plugins/share/linkRoutes.js');
const { cutPairedShares, openPairedShare } = require('../dist/plugins/share/pairedShare.js');

const waitFor = async (check, what, timeoutMs = 20000) => {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const value = await check();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`Timed out waiting for ${what}`);
};

test('addresses of the TLS port', () => {
  assert.strictEqual(linkAddress('192.168.1.5', 47801), '192.168.1.5:47801');
  assert.strictEqual(linkAddress(' https://pc.example:9000/ ', 47801), 'pc.example:9000');
  assert.strictEqual(linkAddress('fd00::2', 47801), '[fd00::2]:47801');
  assert.strictEqual(linkAddress('[fd00::2]:5', 47801), '[fd00::2]:5');
  for (const bad of ['', 'a b', 'user@host', 'host/path', 'host:99999']) {
    assert.strictEqual(linkAddress(bad, 47801), null, bad);
  }
});

test('the TLS port: no address check, but a key and a scope', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'link-routes-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const trust = new TrustStore(() => tmp);
  const { cert, fingerprint } = loadHostIdentity(tmp);
  let scopes = ['pull'];
  const app = createHostLinkApp(
    trust,
    async () => ({}),
    () => ({ name: 'Phone', scopes }),
    (routes) => registerShareLinkRoutes(routes),
  );
  const call = (url, certificate = new crypto.X509Certificate(cert)) =>
    app.request(url, undefined, {
      incoming: {
        socket: { remoteAddress: '8.8.8.8', getPeerX509Certificate: () => certificate },
      },
    });

  assert.strictEqual((await call('/api/share/ping')).status, 403);
  await trust.add({ fingerprint, name: 'Phone', scopes, ref: 'grant' });
  assert.strictEqual((await call('/api/share/ping')).status, 200);
  assert.strictEqual(
    (
      await app.request('/api/share/ping', undefined, {
        incoming: { socket: { getPeerX509Certificate: () => undefined } },
      })
    ).status,
    401,
  );
  scopes = ['process'];
  for (const url of ['/api/share/ping', '/api/share/manifest', '/api/share/items/song/x']) {
    assert.strictEqual((await call(url)).status, 403, url);
  }
});

// B, the other host, is a second process; A, which copies from it, is this one.
test('copying from a paired host over its TLS port', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'link-clients-'));
  const dirs = Object.fromEntries(
    ['aSongs', 'aState', 'bSongs', 'bNotes', 'bConfig'].map((name) => {
      fs.mkdirSync(path.join(tmp, name));
      return [name, path.join(tmp, name)];
    }),
  );
  fs.writeFileSync(path.join(dirs.bConfig, 'config.json'), '{}');
  const folder = path.join(dirs.bSongs, 'Band - Stems');
  fs.mkdirSync(folder);
  const audio = crypto.randomBytes(3_000_000);
  const files = {
    'Stems.txt':
      '#TITLE:Stems\n#ARTIST:Band\n#MP3:Stems.mp3\n#VOCALS:vocals.mp3\n' +
      '#INSTRUMENTAL:instrumental.mp3\n#BPM:120\n: 0 4 60 La\nE\n',
    'Stems.mp3': audio,
    'vocals.mp3': crypto.randomBytes(200_000),
    'instrumental.mp3': crypto.randomBytes(200_000),
  };
  for (const [name, data] of Object.entries(files)) {
    fs.writeFileSync(path.join(folder, name), data);
  }

  const port = await freePort();
  const linkPort = await freePort();
  const B = `http://127.0.0.1:${port}`;
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'dist', 'index.js')], {
    env: {
      PATH: process.env.PATH,
      CONFIG_PATH: path.join(dirs.bConfig, 'config.json'),
      TOKEN: 'b-master-token',
      PORT: String(port),
      HOST_LINK_PORT: String(linkPort),
      MUSIC_DIR: dirs.bSongs,
      NOTES_DIR: dirs.bNotes,
      DRAWPOT_DIR: path.join(dirs.bConfig, 'drawpots'),
      PLUGINS: 'melodiq',
      NO_BROWSER: 'true',
    },
    stdio: 'ignore',
  });
  const owner = async (url, method = 'GET', body) => {
    const res = await fetch(`${B}${url}`, {
      method,
      headers: { Authorization: 'Bearer b-master-token', 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    return res.json();
  };
  await waitFor(
    async () => (await fetch(`${B}/health`).catch(() => null))?.ok === true,
    'server B to start',
  );

  const { serverConfig } = require('../dist/config.js');
  const scanner = require('../dist/plugins/melodiq/services/scanner.js');
  const { HostStore } = require('../dist/plugins/share/hosts.js');
  const { PullManager } = require('../dist/plugins/share/pullManager.js');
  const { registerShareKind } = require('../dist/plugins/share/kinds.js');
  const { songShare } = require('../dist/plugins/melodiq/shareSongs.js');
  // this process copies without a server of its own, so no plugin has done it
  registerShareKind(songShare);
  serverConfig.directories.push(dirs.aSongs);
  await scanner.initialScan();
  t.after(async () => {
    const ended = once(child, 'exit');
    if (child.kill()) await ended;
    serverConfig.directories.splice(serverConfig.directories.indexOf(dirs.aSongs), 1);
    fs.rmSync(tmp, { recursive: true, force: true });
  });

  const hosts = new HostStore(() => dirs.aState);
  const manager = new PullManager(hosts);
  await pairHosts({ manager, stateDir: dirs.aState, owner, port });
  await owner('/api/share/close', 'POST');
  const [{ id, url }] = hosts.list();
  assert.strictEqual(url, `127.0.0.1:${linkPort}`);
  const stored = fs.readFileSync(path.join(dirs.aState, 'share-hosts.json'), 'utf-8');
  assert.strictEqual(/secret/i.test(stored), false);

  await t.test('a code that names the paired host again leaves its pin alone', async () => {
    const before = hosts.get(hosts.list()[0].id);
    const { code } = await owner('/api/share/open', 'POST', { remember: true });
    await manager.connect(`localhost:${port}`, code, pairingOf(dirs.aState), true);
    manager.disconnect();
    assert.deepStrictEqual(hosts.get(before.id), before);
    assert.strictEqual(pairingOf(dirs.aState).status('host', before.id).state, 'confirmed');
    // nothing to compare here, so the other side's request is turned down
    const { grants } = await owner('/api/share/grants');
    for (const g of grants.filter((g) => g.link?.state === 'pending')) {
      await owner(`/api/share/grants/${g.id}`, 'DELETE');
    }
    await owner('/api/share/close', 'POST');
  });

  await t.test('another key is refused before anything is sent', async () => {
    const identity = loadHostIdentity(dirs.aState);
    const target = { address: url, fingerprint: 'f'.repeat(64), identity };
    await assert.rejects(
      linkFetch(target, '/api/share/manifest'),
      (error) => error.constructor.name === 'WrongHostError',
    );
  });

  await t.test('pull with stems, a partial file continued', async () => {
    const target = path.join(dirs.aSongs, 'Band - Stems');
    fs.mkdirSync(target);
    fs.writeFileSync(path.join(target, '.Stems.mp3.part'), audio.subarray(0, 1_000_000));
    assert.strictEqual((await manager.connectRemembered(id)).connected, true);
    assert.match(manager.status().source.url, /^https:/);
    const items = await manager.list();
    await manager.start(items.map(({ kind, id: item }) => ({ kind, id: item })));
    await waitFor(() => !manager.status().running, 'the copy');
    assert.strictEqual(manager.status().items[0].status, 'done');
    for (const [name, data] of Object.entries(files)) {
      assert.ok(fs.readFileSync(path.join(target, name)).equals(Buffer.from(data)), name);
    }
  });

  await t.test('separated versions of songs both have, over the TLS port', async () => {
    const target = path.join(dirs.aSongs, 'Band - Stems');
    fs.rmSync(path.join(target, 'vocals.mp3'));
    fs.rmSync(path.join(target, 'instrumental.mp3'));
    const txt = files['Stems.txt'].replace(/#(VOCALS|INSTRUMENTAL):.*\n/g, '');
    fs.writeFileSync(path.join(target, 'Stems.txt'), txt);
    await scanner.refreshSongFolder(target);

    await manager.connectRemembered(id);
    assert.match(manager.status().source.url, /^https:/);
    await waitFor(() => !manager.stemOffers().checking, 'the comparison');
    const [offer] = manager.stemOffers().offers;
    assert.strictEqual(offer?.recording, 'same');
    await manager.start([{ kind: 'song', id: offer.id, stems: 'add' }]);
    await waitFor(() => !manager.status().running, 'the stems');
    assert.strictEqual(manager.status().items[0].status, 'done');
    assert.ok(fs.readFileSync(path.join(target, 'vocals.mp3')).equals(files['vocals.mp3']));
  });

  await t.test('the last working address first, then the others', async () => {
    const dead = `127.0.0.1:${await freePort()}`;
    hosts.addAddress(id, dead);
    assert.strictEqual(hosts.list()[0].url, dead);
    await manager.connectRemembered(id);
    assert.deepStrictEqual(hosts.list()[0].addresses, [url, dead]);
    // a typed address, here the plain port's: the TLS port at that host is tried too
    await manager.connectRemembered(id, `localhost:${port}`);
    assert.strictEqual(hosts.list()[0].url, `localhost:${linkPort}`);
  });

  await t.test('away, and back', async () => {
    const away = new HostStore(() => dirs.aState);
    const [host] = away.list();
    const file = path.join(dirs.aState, 'share-hosts.json');
    const before = fs.readFileSync(file, 'utf-8');
    const state = JSON.parse(before);
    state.hosts[0].addresses = [`127.0.0.1:${await freePort()}`];
    fs.writeFileSync(file, JSON.stringify(state));
    await assert.rejects(new PullManager(away).connectRemembered(host.id), /cannot be reached/);
    assert.strictEqual(away.list()[0].away, true);
    fs.writeFileSync(file, before);
    await new PullManager(away).connectRemembered(host.id);
    assert.strictEqual(away.list()[0].away, false);
  });

  await t.test('forgetting a host stops what already runs to it', async () => {
    const share = await openPairedShare(hosts, id);
    assert.strictEqual((await share.fetch('/api/share/ping')).status, 200);
    const file = fs.readFileSync(path.join(dirs.aState, 'share-hosts.json'), 'utf-8');
    const running = await share.fetch('/api/share/manifest');
    cutPairedShares(hosts, id);
    await running.text().catch(() => undefined);
    hosts.forget(id);
    await assert.rejects(share.fetch('/api/share/ping'), /not remembered/);
    fs.writeFileSync(path.join(dirs.aState, 'share-hosts.json'), file);
  });

  await t.test('a pin of another key counts as not there; a revoked host is told so', async () => {
    const trust = new TrustStore(() => dirs.aState);
    const [pin] = trust.list();
    await trust.add({ ...pin, fingerprint: 'e'.repeat(64) });
    await assert.rejects(manager.connectRemembered(id), /cannot be reached/);
    await trust.add(pin);
    await manager.connectRemembered(id);
    const [grant] = (await owner('/api/share/grants')).grants;
    await owner(`/api/share/grants/${grant.id}`, 'DELETE');
    await assert.rejects(manager.connectRemembered(id), /no longer remembers/);
  });
});
