const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const { lanAddresses } = require('../dist/core/lanAddresses.js');
const { RoomListener, roomListenerSettings } = require('../dist/core/roomListener.js');

const FAKE = path.join(__dirname, '..', 'test-support', 'fake-listener.cjs');
const READY = {
  ready: true,
  udp: 47800,
  control: 41234,
  certHash: 'A'.repeat(43),
  hostToken: 'b'.repeat(48),
};

const until = async (condition, ms = 3000) => {
  const end = Date.now() + ms;
  while (!condition()) {
    if (Date.now() > end) throw new Error('condition not met in time');
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
};

const runFake =
  (env = {}) =>
  (binary, args) =>
    spawn(process.execPath, [binary, ...args], {
      stdio: ['pipe', 'pipe', 'pipe'],
      env: { ...process.env, ...env },
    });

test('roomListenerSettings', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'room-listener-'));
  const binary = path.join(
    dir,
    process.platform === 'win32' ? 'nexumia-listener.exe' : 'nexumia-listener',
  );
  fs.writeFileSync(binary, '');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));

  await t.test('off without a binary', () => {
    assert.strictEqual(roomListenerSettings({}, [os.tmpdir()]), null);
    assert.strictEqual(
      roomListenerSettings({ ROOM_LISTENER_BIN: path.join(dir, 'missing') }, [dir]),
      null,
    );
  });

  await t.test('finds the binary next to the server', () => {
    const settings = roomListenerSettings({}, [dir]);
    assert.strictEqual(settings.binary, binary);
    assert.strictEqual(settings.udpPort, 47800);
  });

  await t.test('environment overrides', () => {
    const settings = roomListenerSettings(
      {
        ROOM_LISTENER_BIN: binary,
        ROOM_LISTENER_UDP_PORT: '50000',
        CONFIG_PATH: path.join(dir, 'config.json'),
      },
      [],
    );
    assert.strictEqual(settings.udpPort, 50000);
    assert.strictEqual(settings.dataDir, path.join(dir, 'room-listener'));
    assert.strictEqual(
      roomListenerSettings({ ROOM_LISTENER_UDP_PORT: 'abc' }, [dir]).udpPort,
      47800,
    );
    assert.strictEqual(roomListenerSettings({ ROOM_LISTENER: 'off' }, [dir]), null);
  });
});

test('lanAddresses', async (t) => {
  const entry = (address, internal = false) => ({
    address,
    internal,
    family: address.includes(':') ? 'IPv6' : 'IPv4',
  });
  const interfaces = {
    lo: [entry('127.0.0.1', true), entry('::1', true)],
    wlan0: [
      entry('2001:db8::20'),
      entry('2001:db8::bad:1'),
      entry('fd00::20'),
      entry('fe80::20'),
      entry('192.168.1.20'),
    ],
    ap0: [entry('10.42.0.1')],
  };

  await t.test('IPv4 first, then unique local, then global; no loopback or link-local', () => {
    assert.deepStrictEqual(lanAddresses(interfaces, ''), [
      '192.168.1.20',
      '10.42.0.1',
      'fd00::20',
      '2001:db8::20',
      '2001:db8::bad:1',
    ]);
  });

  await t.test('leaves out what Linux marks as temporary or deprecated', () => {
    const table = [
      '20010db8000000000000000000000020 03 40 00 00    wlan0',
      '20010db800000000000000000bad0001 03 40 00 01    wlan0',
      'fd000000000000000000000000000020 03 40 00 a0    wlan0',
      'garbage',
      '',
    ].join('\n');
    assert.deepStrictEqual(lanAddresses(interfaces, table), [
      '192.168.1.20',
      '10.42.0.1',
      '2001:db8::20',
    ]);
  });

  await t.test('an IPv6-only network', () => {
    assert.deepStrictEqual(lanAddresses({ wlan0: [entry('fe80::1'), entry('fd00::1')] }, ''), [
      'fd00::1',
    ]);
  });
});

test('RoomListener', async (t) => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'room-listener-data-'));
  t.after(() => fs.rmSync(dataDir, { recursive: true, force: true }));
  const settings = { binary: FAKE, udpPort: 47811, dataDir: path.join(dataDir, 'nested') };
  const quiet = () => {};

  await t.test('starts the helper and reads its ready line', async () => {
    const listener = new RoomListener(settings, { spawnProcess: runFake(), log: quiet });
    assert.strictEqual(listener.info, null);
    listener.start();
    await until(() => listener.info !== null);
    assert.strictEqual(listener.info.udpPort, 47811);
    assert.ok(fs.statSync(settings.dataDir).isDirectory());
    listener.stop();
    assert.strictEqual(listener.info, null);
  });

  await t.test('ignores a first line that is not a valid ready line', async () => {
    for (const line of [
      'listening',
      '[]',
      'null',
      JSON.stringify({ ...READY, ready: false }),
      JSON.stringify({ ...READY, udp: 0 }),
      JSON.stringify({ ...READY, control: 70000 }),
      JSON.stringify({ ...READY, certHash: 'short' }),
      JSON.stringify({ ...READY, hostToken: 'has space in it, not a token' }),
    ]) {
      let exited = false;
      const run = runFake({ FAKE_LISTENER_LINE: line });
      const listener = new RoomListener(settings, {
        log: quiet,
        spawnProcess: (binary, args) => {
          const child = run(binary, args);
          child.stdout.once('data', () => setTimeout(() => (exited = true), 20));
          return child;
        },
      });
      listener.start();
      await until(() => exited);
      assert.strictEqual(listener.info, null, line);
      listener.stop();
    }
  });

  await t.test('restarts the helper after it exits', async () => {
    let starts = 0;
    const crash = runFake({ FAKE_LISTENER_MODE: 'crash' });
    const listener = new RoomListener(settings, {
      restartDelayMs: 20,
      log: quiet,
      spawnProcess: (binary, args) => {
        starts += 1;
        return crash(binary, args);
      },
    });
    listener.start();
    await until(() => starts >= 3);
    listener.stop();
    const after = starts;
    await new Promise((resolve) => setTimeout(resolve, 120));
    assert.strictEqual(starts, after, 'no restart after stop()');
  });

  await t.test('a missing binary does not throw', async () => {
    const messages = [];
    const listener = new RoomListener(
      { ...settings, binary: path.join(dataDir, 'missing') },
      { restartDelayMs: 10000, log: (message) => messages.push(message) },
    );
    listener.start();
    await until(() => messages.length > 0);
    assert.strictEqual(listener.info, null);
    listener.stop();
  });
});

test('GET /api/room-listener', async (t) => {
  const { createGalaxyServer } = require('../dist/core/app.js');
  const { serverConfig } = require('../dist/config.js');
  const info = {
    udpPort: 47800,
    controlPort: 41234,
    certHash: 'A'.repeat(43),
    hostToken: 'b'.repeat(48),
  };
  const auth = { Authorization: `Bearer ${serverConfig.token}` };

  await t.test('needs the owner', async () => {
    const app = await createGalaxyServer({
      port: 3000,
      activePlugins: [],
      roomListenerInfo: () => info,
    });
    assert.strictEqual((await app.request('/api/room-listener')).status, 401);
    const key = serverConfig.createApiKey('guest', false, false);
    const res = await app.request('/api/room-listener', {
      headers: { Authorization: `Bearer ${key.token}` },
    });
    assert.strictEqual(res.status, 403);
  });

  await t.test('reports the listener to the owner', async () => {
    const app = await createGalaxyServer({
      port: 3000,
      activePlugins: [],
      roomListenerInfo: () => info,
    });
    const body = await (await app.request('/api/room-listener', { headers: auth })).json();
    assert.strictEqual(body.available, true);
    assert.strictEqual(body.udpPort, 47800);
    assert.strictEqual(body.certHash, info.certHash);
    assert.ok(Array.isArray(body.addresses));
    assert.ok(
      body.addresses.every(
        (address) =>
          net.isIP(address) && address !== '127.0.0.1' && !/^(::1$|fe[89ab])/.test(address),
      ),
    );
    assert.strictEqual(body.controlUrl, `ws://127.0.0.1:41234/host?token=${info.hostToken}`);
  });

  await t.test('says so when no listener runs', async () => {
    const app = await createGalaxyServer({ port: 3000, activePlugins: [] });
    const body = await (await app.request('/api/room-listener', { headers: auth })).json();
    assert.deepStrictEqual(body, { available: false });
  });
});
