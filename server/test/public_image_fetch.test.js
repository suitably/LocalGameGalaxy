// #1535: images of an imported game never come from the server's own network.
const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const { publicImages } = require('../dist/plugins/tabletop/services/publicImageFetch.js');

const { fetch: fetchPublicFile, isPublicUrl, isPublicAddress } = publicImages;

const MAX = 1000;
const resolvesTo =
  (...addresses) =>
  async () =>
    addresses.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));

test('knows which addresses are public', () => {
  for (const address of [
    '127.0.0.1',
    '10.1.2.3',
    '172.31.0.1',
    '192.168.1.1',
    '169.254.169.254',
    '100.100.1.1',
    '0.0.0.0',
    '224.0.0.1',
    '255.255.255.255',
    '::',
    '::1',
    '::ffff:8.8.8.8',
    'fd00::1',
    'fe80::1%eth0',
    'ff02::1',
    '64:ff9b::7f00:1',
    '64:ff9b::c0a8:101',
    '2002:7f00:1::',
    'x',
    '',
  ]) {
    assert.strictEqual(isPublicAddress(address), false, address);
  }
  for (const address of ['8.8.8.8', '172.32.0.1', '2606:4700::1111', '64:ff9b::808:808']) {
    assert.strictEqual(isPublicAddress(address), true, address);
  }
  assert.strictEqual(isPublicUrl('http://0x7f.1/'), false);
  assert.strictEqual(isPublicUrl('http://127.0.0.1.nip.io/'), true); // only its lookup tells
});

test('never connects to a host name with a local address', async (t) => {
  let requests = 0;
  const server = http.createServer((_req, res) => {
    requests += 1;
    res.end('secret');
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  t.after(() => server.close());
  const url = `http://images.example:${server.address().port}/a.png`;
  for (const addresses of [['127.0.0.1'], ['8.8.8.8', '127.0.0.1'], ['::1'], []]) {
    await assert.rejects(fetchPublicFile(url, MAX, resolvesTo(...addresses)), /no public address/);
  }
  assert.strictEqual(requests, 0);
});

test('downloads, follows redirects to public hosts only, and stops at the limit', async (t) => {
  const big = Buffer.alloc(MAX + 1);
  const server = http.createServer((req, res) => {
    if (req.url === '/ok') res.writeHead(200, { 'content-type': 'image/png' }).end('png');
    else if (req.url === '/hop') res.writeHead(302, { location: '/ok' }).end();
    else if (req.url === '/local') res.writeHead(302, { location: 'http://127.0.0.1/' }).end();
    else if (req.url === '/loop') res.writeHead(302, { location: '/loop' }).end();
    else if (req.url === '/big') {
      res.write(big); // no Content-Length
      res.end();
    } else res.writeHead(404).end();
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  // stands for a public host: every connection really goes to the server above
  const net = require('node:net');
  const { connect } = net.Socket.prototype;
  const lookups = [];
  net.Socket.prototype.connect = function (...args) {
    const options = Array.isArray(args[0]) ? args[0][0] : args[0];
    if (options.host !== 'public.example') return connect.apply(this, args);
    options.lookup(options.host, { all: true }, (err, list) => {
      lookups.push(list);
      if (err) this.destroy(err);
      else connect.call(this, { host: '127.0.0.1', port: server.address().port });
    });
    return this;
  };
  t.after(() => {
    net.Socket.prototype.connect = connect;
    server.close();
  });
  const get = (path) => fetchPublicFile(`http://public.example${path}`, MAX, resolvesTo('8.8.8.8'));
  const png = { contentType: 'image/png', bytes: Buffer.from('png') };
  assert.deepStrictEqual(await get('/ok'), png);
  assert.deepStrictEqual(await get('/hop'), png);
  assert.strictEqual(lookups.length, 3);
  for (const path of ['/local', '/loop', '/big', '/none']) {
    assert.strictEqual(await get(path), null, path);
  }
});
