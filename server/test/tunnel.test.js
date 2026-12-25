const test = require('node:test');
const assert = require('node:assert');
const { EventEmitter } = require('node:events');

const { cloudflareTunnel } = require('../dist/core/tunnel.js');

const CloudflareTunnel = cloudflareTunnel.constructor;

const until = async (condition) => {
  for (const end = Date.now() + 3000; !condition();) {
    if (Date.now() > end) throw new Error('condition not met in time');
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
};

/** A tunnel whose cloudflared processes are objects the test controls. */
function fakeTunnel(t, options = {}) {
  const children = [];
  const logs = [];
  const tunnel = new CloudflareTunnel({
    restartDelayMs: 10,
    log: (message) => logs.push(message),
    spawnProcess: () => {
      const child = new EventEmitter();
      child.stdout = new EventEmitter();
      child.stderr = new EventEmitter();
      child.kill = () => (child.killed = true);
      child.print = (text) => child.stderr.emit('data', Buffer.from(text));
      children.push(child);
      return child;
    },
    ...options,
  });
  t.after(() => tunnel.stop());
  return { tunnel, children, logs };
}

test('a tunnel that ended has no address and gets a new one (#1540)', async (t) => {
  const { tunnel, children, logs } = fakeTunnel(t);
  const started = tunnel.start(3000);
  children[0].print('INF | https://first-name.trycloudflare.com |');
  assert.strictEqual(await started, 'https://first-name.trycloudflare.com');
  assert.strictEqual(tunnel.getUrl(), 'https://first-name.trycloudflare.com');

  children[0].emit('exit', 1, null);
  assert.strictEqual(tunnel.getUrl(), null);
  await until(() => children.length === 2);
  children[1].print('https://second-name.trycloudflare.com');
  assert.strictEqual(tunnel.getUrl(), 'https://second-name.trycloudflare.com');
  assert.match(logs.join('\n'), /cloudflared ended \(1\)[\s\S]*second-name/);
});

test('a tunnel that cannot be created answers start and is tried again', async (t) => {
  const { tunnel, children } = fakeTunnel(t);
  const started = tunnel.start(3000);
  children[0].print('failed to request quick Tunnel: Post "https://api.trycloudflare.com/tunnel"');
  assert.strictEqual(tunnel.getUrl(), null);
  children[0].emit('exit', 1, null);
  assert.strictEqual(await started, null);
  await until(() => children.length === 2);
});

test('an address after the start timeout still counts', async (t) => {
  const { tunnel, children } = fakeTunnel(t, { startTimeoutMs: 10 });
  assert.strictEqual(await tunnel.start(3000), null);
  children[0].print('https://late-name.trycloudflare.com');
  assert.strictEqual(tunnel.getUrl(), 'https://late-name.trycloudflare.com');
});

test('stop ends cloudflared for good', async (t) => {
  const { tunnel, children } = fakeTunnel(t);
  const started = tunnel.start(3000);
  children[0].print('https://some-name.trycloudflare.com');
  await started;
  tunnel.stop();
  assert.ok(children[0].killed);
  assert.strictEqual(tunnel.getUrl(), null);
  children[0].emit('exit', null, 'SIGTERM');
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.strictEqual(children.length, 1);
});

test('without cloudflared there is no second try', async (t) => {
  const { tunnel, children, logs } = fakeTunnel(t);
  const started = tunnel.start(3000);
  children[0].emit('error', Object.assign(new Error('spawn'), { code: 'ENOENT' }));
  assert.strictEqual(await started, null);
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.strictEqual(children.length, 1);
  assert.match(logs[0], /not found/);
});
