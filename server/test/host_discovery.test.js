const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { decodeMessage, encodeMessage } = require('../dist/core/discovery/dnsMessage.js');
const record = require('../dist/core/discovery/record.js');
const { FoundHosts } = require('../dist/core/discovery/foundHosts.js');
const { HostDiscovery } = require('../dist/core/discovery/discovery.js');
const { DiscoverySettings, discoveryAllowed } = require('../dist/core/discovery/settings.js');
const { udpTransport } = require('../dist/core/discovery/transport.js');
const { createHostLinkApp } = require('../dist/core/hostLink/app.js');
const { loadHostIdentity } = require('../dist/core/hostLink/identity.js');
const { startHostLink } = require('../dist/core/hostLink/listener.js');
const { TrustStore } = require('../dist/core/hostLink/trustStore.js');
const { HostStore } = require('../dist/plugins/share/hosts.js');
const { openPairedShare } = require('../dist/plugins/share/pairedShare.js');
const { localNetworkAddresses } = require('../dist/utils/lanInterface.js');

const SERVICE_TYPE = '_nexumia-host._tcp.local';
// the caps of foundHosts.ts
const MAX_FOUND = 32;
const MAX_ADDRESSES = 4;
const FP = 'a'.repeat(64);
const OTHER = 'b'.repeat(64);
const HOST = { fingerprint: FP, name: 'Living room', linkPort: 47801, plainPort: 3000 };

const tmpDir = (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'discovery-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
};

const roundTrip = (message) => record.foundRecords(decodeMessage(encodeMessage(message)));

/** The network as one shared wire; every end hears all, also itself, as with multicast. */
function wire() {
  const ends = [];
  const deliver = (data, address, port = 5353) =>
    ends.forEach((end) => end.handler?.(data, { address, port }));
  return {
    deliver,
    end: (address) => async () => {
      const end = { handler: null };
      ends.push(end);
      return {
        send: async (data) => deliver(data, address),
        join: () => {},
        onMessage: (handler) => (end.handler = handler),
        close: async () => void ends.splice(ends.indexOf(end), 1),
      };
    },
  };
}

const discovery = (t, net, address, options = {}) => {
  let announce = true;
  const instance = new HostDiscovery({
    transport: net.end(address),
    interfaces: () => [address],
    settings: { announce: () => announce, setAnnounce: (on) => (announce = on) },
    isPaired: () => false,
    allowed: () => true,
    waitMs: 5,
    ...options,
  });
  t.after(() => instance.stop());
  return instance;
};

test('an announcement says the ports, the fingerprint and the name', () => {
  assert.deepStrictEqual(roundTrip(record.announcement(HOST, ['192.168.1.5'], 150)), [
    { ...HOST, ttl: 150 },
  ]);
  const txt = record.announcement(HOST, [], 150).records.find((r) => r.type === 'TXT');
  assert.deepStrictEqual(
    txt.entries.map((e) => e.split('=')[0]),
    ['v', 'fp', 'lp', 'pp', 'n'],
  );
  assert.ok(record.asksForHosts(decodeMessage(encodeMessage(record.hostQuery()))));
  assert.deepStrictEqual(roundTrip(record.hostQuery()), []);
});

test('hostile records are not believed', () => {
  const good = ['v=1', `fp=${FP}`, 'lp=47801', 'pp=3000', 'n=PC'];
  const answer = (entries, ttl = 120, name = `x.${SERVICE_TYPE}`) => ({
    response: true,
    questions: [],
    records: [{ type: 'TXT', name, ttl, entries }],
  });
  assert.strictEqual(roundTrip(answer(good)).length, 1);
  const replaced = (key, value) =>
    good.map((e) => (e.startsWith(`${key}=`) ? `${key}=${value}` : e));
  for (const [key, value] of [
    ['v', '2'],
    ['fp', 'A'.repeat(64)],
    ['fp', 'a'.repeat(63)],
    ['fp', `../${'a'.repeat(61)}`],
    ['lp', '0'],
    ['lp', '65536'],
    ['pp', '3000abc'],
    ['n', ''],
    ['n', 'x'.repeat(61)],
    ['n', '<img src=x>'],
    ['n', '../etc'],
    ['n', 'a\\b'],
    ['n', 'evil‮txt'],
    ['n', 'two\nlines'],
  ]) {
    assert.deepStrictEqual(roundTrip(answer(replaced(key, value))), [], `${key}=${value}`);
  }
  assert.deepStrictEqual(roundTrip(answer(good.slice(1))), []);
  assert.deepStrictEqual(roundTrip(answer(good, 120, 'x._other._tcp.local')), []);
  assert.strictEqual(roundTrip(answer(good, 4_000_000))[0].ttl, record.MAX_TTL);
  // the first of a repeated key counts
  assert.strictEqual(roundTrip(answer([...good, `fp=${OTHER}`]))[0].fingerprint, FP);
});

test('broken and oversized packets are dropped', () => {
  const good = encodeMessage(record.announcement(HOST, ['192.168.1.5'], 150));
  for (let length = 0; length < good.length; length++) {
    assert.strictEqual(decodeMessage(good.subarray(0, length)), null, `cut at ${length}`);
  }
  assert.strictEqual(decodeMessage(Buffer.alloc(5000)), null);
  const header = (questions) => {
    const b = Buffer.alloc(12);
    b.writeUInt16BE(questions, 4);
    return b;
  };
  assert.strictEqual(decodeMessage(header(65)), null);
  // a name that points at itself, and one that points ahead
  for (const name of [
    [0xc0, 12],
    [0xc0, 40],
    [1, 97, 0xc0, 12],
  ]) {
    const packet = Buffer.concat([header(1), Buffer.from([...name, 0, 12, 0, 1])]);
    assert.strictEqual(decodeMessage(packet), null, String(name));
  }
  // random bytes never throw
  let seed = 7;
  for (let i = 0; i < 2000; i++) {
    const noise = Buffer.from(
      Array.from({ length: 12 + (i % 80) }, () => (seed = (seed * 31 + 11) % 251)),
    );
    noise.writeUInt16BE(1, 4);
    noise.writeUInt16BE(1, 6);
    noise.writeUInt32BE(0, 8);
    assert.doesNotThrow(() => decodeMessage(noise));
  }
});

test('found hosts expire, are capped, and paired ones are not crowded out', () => {
  let now = 0;
  const found = new FoundHosts(
    (fingerprint) => fingerprint === FP,
    () => now,
  );
  const stranger = (i) => String(i).padStart(64, '0');
  for (let i = 0; i < MAX_FOUND + 20; i++) {
    found.add({ ...HOST, fingerprint: stranger(i), ttl: 100 }, '192.168.1.9');
  }
  assert.strictEqual(found.list().length, MAX_FOUND);
  found.add({ ...HOST, ttl: 100 }, '192.168.1.5');
  assert.deepStrictEqual(found.linkAddresses(FP), ['192.168.1.5:47801']);

  for (let i = 10; i < 20; i++) found.add({ ...HOST, ttl: 100 }, `192.168.1.${i}`);
  assert.strictEqual(found.linkAddresses(FP).length, MAX_ADDRESSES);
  assert.strictEqual(found.linkAddresses(FP)[0], '192.168.1.19:47801');

  // a goodbye takes back only its own sender's record
  found.add({ ...HOST, ttl: 0 }, '192.168.1.99');
  assert.strictEqual(found.linkAddresses(FP).length, MAX_ADDRESSES);
  found.add({ ...HOST, ttl: 0 }, '192.168.1.19');
  assert.strictEqual(found.linkAddresses(FP)[0], '192.168.1.18:47801');

  now = 101_000;
  assert.deepStrictEqual(found.list(), []);
});

test('two instances find each other, and the switch takes one back', async (t) => {
  const net = wire();
  let clock = 0;
  const a = discovery(t, net, '192.168.1.5', { now: () => (clock += 2000) });
  const b = discovery(t, net, '192.168.1.6', { now: () => (clock += 2000) });
  await a.start(HOST);
  await b.start({ ...HOST, fingerprint: OTHER, name: 'Phone' });
  await new Promise((resolve) => setImmediate(resolve));

  assert.deepStrictEqual(
    b.list().map((h) => [h.name, h.address]),
    [['Living room', '192.168.1.5']],
  );
  assert.deepStrictEqual(
    a.list().map((h) => [h.name, h.address]),
    [['Phone', '192.168.1.6']],
  );

  await a.setAnnounce(false);
  assert.deepStrictEqual(b.list(), []);
  b.search();
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepStrictEqual(b.list(), [], 'a switched-off host does not answer');
  assert.strictEqual(a.list().length, 1, 'and still looks');
});

test('only multicast DNS from the local network is read', async (t) => {
  const net = wire();
  const a = discovery(t, net, '192.168.1.5');
  await a.start(null);
  const packet = encodeMessage(record.announcement(HOST, [], 150));
  net.deliver(packet, '8.8.8.8');
  net.deliver(packet, '192.168.1.7', 40000);
  assert.deepStrictEqual(a.list(), []);
  net.deliver(packet, '192.168.1.7');
  assert.strictEqual(a.list()[0].address, '192.168.1.7');
});

test('the switch is stored, and the environment can forbid discovery', (t) => {
  const dir = tmpDir(t);
  const settings = new DiscoverySettings(() => dir);
  assert.strictEqual(settings.announce(), true);
  settings.setAnnounce(false);
  assert.strictEqual(new DiscoverySettings(() => dir).announce(), false);
  assert.strictEqual(discoveryAllowed({}), true);
  assert.strictEqual(discoveryAllowed({ HOST_DISCOVERY: 'off' }), false);
});

test('a found address is only a candidate: the pinned key decides', async (t) => {
  const [mine, theirs, impostor] = [tmpDir(t), tmpDir(t), tmpDir(t)];
  const me = loadHostIdentity(mine);
  const serve = async (dir) => {
    const trust = new TrustStore(() => dir);
    await trust.add({ fingerprint: me.fingerprint, name: 'Me', scopes: ['pull'] });
    const app = createHostLinkApp(
      trust,
      async () => ({}),
      () => null,
    );
    const link = await startHostLink(app, loadHostIdentity(dir), 0);
    t.after(() => link.close());
    return link;
  };
  const real = await serve(theirs);
  const fake = await serve(impostor);
  const hosts = new HostStore(() => mine);
  // its stored address is a port where nothing listens: the host "moved"
  hosts.save({ id: 'h', name: 'PC', scopes: [], linkPort: 1 }, '127.0.0.1:1');
  await new TrustStore(() => mine).add({
    fingerprint: real.fingerprint,
    name: 'PC',
    scopes: ['pull'],
    role: 'host',
    ref: 'h',
  });
  const found = (port, late = false) => {
    let there = !late;
    return {
      linkAddresses: () => (there ? [`127.0.0.1:${port}`] : []),
      lookAgain: async () => void (there = true),
    };
  };

  await assert.rejects(
    openPairedShare(hosts, 'h', undefined, found(fake.port)),
    /cannot be reached/,
  );
  assert.deepStrictEqual(hosts.get('h').addresses, ['127.0.0.1:1']);
  assert.strictEqual(new TrustStore(() => mine).list()[0].fingerprint, real.fingerprint);

  // found only after asking the network again
  await openPairedShare(hosts, 'h', undefined, found(real.port, true));
  assert.deepStrictEqual(hosts.get('h').addresses, [`127.0.0.1:${real.port}`, '127.0.0.1:1']);
  assert.strictEqual(hosts.get('h').name, 'PC');
});

test('two instances find each other over multicast', async (t) => {
  const interfaces = localNetworkAddresses();
  // not every test environment has a network with multicast: ask with a probe first
  if (!(await multicastWorks(interfaces))) return t.skip('no multicast here');
  const options = {
    interfaces: () => interfaces,
    settings: { announce: () => true, setAnnounce: () => {} },
    isPaired: () => false,
    allowed: () => true,
  };
  const fingerprints = [1, 2].map(() => require('node:crypto').randomBytes(32).toString('hex'));
  const instances = fingerprints.map(() => new HostDiscovery(options));
  t.after(() => Promise.all(instances.map((i) => i.stop())));
  await instances[0].start({ ...HOST, fingerprint: fingerprints[0] });
  await instances[1].start({ ...HOST, fingerprint: fingerprints[1] });
  const end = Date.now() + 5000;
  const sees = (i) =>
    instances[i].linkAddresses(fingerprints[1 - i]).some((a) => a.endsWith(':47801'));
  while (!(sees(0) && sees(1)) && Date.now() < end) {
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  assert.ok(sees(0) && sees(1));
});

async function multicastWorks(interfaces) {
  if (interfaces.length === 0) return false;
  let listener;
  let sender;
  try {
    listener = await udpTransport();
    sender = await udpTransport();
    let heard = false;
    listener.onMessage((data) => (heard ||= data.toString() === 'probe'));
    listener.join(interfaces);
    await sender.send(Buffer.from('probe'), interfaces);
    await new Promise((resolve) => setTimeout(resolve, 300));
    return heard;
  } catch {
    return false;
  } finally {
    await listener?.close();
    await sender?.close();
  }
}
