const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const KEY = 'GUESTTOKEN0123456789';

test('The request log names no key, code or participant (#2195)', async (t) => {
  const { createGalaxyServer } = require('../dist/core/app.js');
  // before the server is made: the logger may keep the function it finds then
  const logged = t.mock.method(console, 'log', () => {}).mock;
  const app = await createGalaxyServer({ activePlugins: ['melodiq', 'tabletop', 'drawpot'] });
  /** The two lines of a GET request, without the time and the colours of the second one. */
  const linesOf = async (url) => {
    logged.resetCalls();
    await app.request(url);
    const lines = logged.calls
      .map(({ arguments: [line] }) => String(line))
      .filter((line) => /^(<--|-->) /.test(line));
    assert.strictEqual(lines.length, 2, 'request and answer are logged');
    for (const line of lines) assert.ok(!line.includes(KEY), line);
    return lines;
  };

  for (const [url, shown] of [
    [`/media?path=/music/x.mp3&token=${KEY}`, '/media?path=/music/x.mp3&token=[hidden]'],
    [`/api/songs?token=${KEY}&page=2`, '/api/songs?token=[hidden]&page=2'],
    [`/api/songs?%74oken=${KEY}`, '/api/songs?%74oken=[hidden]'],
    [`/api/songs?token=${KEY}&token=${KEY}`, '/api/songs?token=[hidden]&token=[hidden]'],
    [`/health?code=${KEY}&apiKey=${KEY}`, '/health?code=[hidden]&apiKey=[hidden]'],
    [`/api/drawpot/abc?participant=${KEY}`, '/api/drawpot/abc?participant=[hidden]'],
    // an address inside the address, as the image proxy gets it
    [
      `/tabletop/proxy-image?url=${encodeURIComponent(`http://tv/media?path=a&token=${KEY}`)}`,
      `/tabletop/proxy-image?url=${encodeURIComponent('http://tv/media?path=a&token=[hidden]')}`,
    ],
  ]) {
    await t.test(shown, async () => {
      const [request, answer] = await linesOf(url);
      assert.strictEqual(request, `<-- GET ${shown}`);
      assert.ok(answer.startsWith(`--> GET ${shown} `), answer);
    });
  }

  await t.test('other addresses stay as they are, also broken ones', async () => {
    for (const url of ['/health', '/api/songs?search=token&page=2', '/health?a=%ZZ&%ZZ=b&c']) {
      assert.strictEqual((await linesOf(url))[0], `<-- GET ${url}`);
    }
  });
});

test('The start banner shows the token on the first start only (#2195)', async (t) => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'nexumia-banner-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const configFile = path.join(dir, 'config.json');
  const port = await new Promise((resolve) => {
    const probe = net.createServer().listen(0, '127.0.0.1', () => {
      const { port: free } = probe.address();
      probe.close(() => resolve(free));
    });
  });
  const {
    NODE_TEST_CONTEXT: _context,
    TOKEN: _token,
    SECURITY_TOKEN: _securityToken,
    ...inherited
  } = process.env;

  /** Starts the server and returns what it printed up to the pairing link. */
  const start = async (extraEnv = {}) => {
    const server = spawn(process.execPath, [path.resolve(__dirname, '../dist/index.js')], {
      cwd: dir,
      env: {
        ...inherited,
        CONFIG_PATH: configFile,
        PORT: String(port),
        PLUGINS: 'relay',
        ROOM_LISTENER: 'off',
        NO_BROWSER: 'true',
        ...extraEnv,
      },
    });
    const exited = new Promise((resolve) => server.on('exit', resolve));
    let output = '';
    try {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`no banner: ${output}`)), 10_000);
        const read = (chunk) => {
          output += chunk;
          if (!/&code=\w+/.test(output)) return;
          clearTimeout(timer);
          resolve();
        };
        server.stdout.on('data', read);
        server.stderr.on('data', read);
      });
    } finally {
      server.kill('SIGKILL');
      await exited;
    }
    return output;
  };

  const first = await start();
  const { token } = JSON.parse(fs.readFileSync(configFile, 'utf8'));
  assert.ok(token && first.includes(`Security Token:  ${token}`), first);

  const second = await start();
  assert.ok(!second.includes(token), second);
  assert.ok(second.includes(`Security token is in ${configFile}`), second);

  const fromEnv = await start({ TOKEN: KEY });
  assert.ok(!fromEnv.includes(KEY), fromEnv);
  assert.match(fromEnv, /Security token is set by the environment/);
});
