const test = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const zlib = require('node:zlib');

const { httpsPost } = require('../dist/utils/http.js');

/** A local server with this handler; closes itself and its open connections after the test. */
async function listen(t, handler) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return `http://127.0.0.1:${server.address().port}/?link=list`;
}

test('httpsPost settles whatever the server does (#1531, #1491)', async (t) => {
  await t.test('answers with status, decoded body and cookies', async (t) => {
    const url = await listen(t, (req, res) => {
      let body = '';
      req.on('data', (d) => (body += d));
      req.on('end', () => {
        res.writeHead(200, { 'Content-Encoding': 'gzip', 'Set-Cookie': 'sid=1' });
        res.end(zlib.gzipSync(`${req.url} ${body}`));
      });
    });
    assert.deepStrictEqual(await httpsPost(url, 'a=b'), {
      status: 200,
      body: '/?link=list a=b',
      cookies: ['sid=1'],
    });
  });

  await t.test('rejects when the server never answers', async (t) => {
    const url = await listen(t, () => {});
    await assert.rejects(httpsPost(url, '', {}, 100), /127\.0\.0\.1 did not answer in time/);
  });

  await t.test('rejects when the server stalls in the middle of the body', async (t) => {
    const url = await listen(t, (_req, res) => res.write('half'));
    await assert.rejects(httpsPost(url, '', {}, 100), /did not answer in time/);
  });

  await t.test('rejects when the connection ends in the middle of a compressed body', async (t) => {
    const url = await listen(t, (_req, res) => {
      res.writeHead(200, { 'Content-Encoding': 'gzip' });
      res.write(zlib.gzipSync('x'.repeat(1000)).subarray(0, 15), () => res.destroy());
    });
    await assert.rejects(httpsPost(url, '', {}, 5000));
  });
});

// The mocked upstream accepts the request and then ends only by the signal it was given.
test('Routes give up on an upstream that does not answer (#1496, #1531)', async (t) => {
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const app = await createGalaxyServer({ port: 3000, activePlugins: ['tabletop', 'melodiq'] });
  const realFetch = global.fetch;
  const realTimeout = AbortSignal.timeout;
  serverConfig.githubToken = 'test';
  t.after(() => {
    global.fetch = realFetch;
    AbortSignal.timeout = realTimeout;
  });
  AbortSignal.timeout = () => realTimeout.call(AbortSignal, 50);
  const stalled = (_url, init) =>
    new Promise((_resolve, reject) => {
      init.signal.addEventListener('abort', () => reject(init.signal.reason));
    });
  const headers = {
    Authorization: `Bearer ${serverConfig.token}`,
    'Content-Type': 'application/json',
  };

  await t.test('Workshop details', async () => {
    global.fetch = stalled;
    const res = await app.request('/api/tabletop/workshop/1/meta', { headers });
    assert.strictEqual(res.status, 504);
  });

  await t.test('Workshop save file', async () => {
    const detail = { result: 1, file_url: 'https://cdn.example/save' };
    global.fetch = (url, init) =>
      new URL(String(url)).hostname === 'api.steampowered.com'
        ? Promise.resolve(Response.json({ response: { publishedfiledetails: [detail] } }))
        : stalled(url, init);
    const res = await app.request('/api/tabletop/workshop/1', { headers });
    assert.strictEqual(res.status, 504);
  });

  await t.test('image proxy', async () => {
    global.fetch = stalled;
    const url = encodeURIComponent('https://i.imgur.com/a.png');
    const res = await app.request(`/tabletop/proxy-image?url=${url}`, { headers });
    assert.strictEqual(res.status, 504);
  });

  await t.test('feedback', async () => {
    global.fetch = stalled;
    const res = await app.request('/api/feedback', {
      method: 'POST',
      headers,
      body: JSON.stringify({ type: 'bug', title: 'T', body: 'B', description: 'B' }),
    });
    assert.strictEqual(res.status, 504);
  });
});
