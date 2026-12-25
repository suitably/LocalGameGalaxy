const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

const serverEntry = path.resolve(__dirname, '../dist/index.js');

const freePort = () =>
  new Promise((resolve) => {
    const probe = net.createServer().listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
const until = async (check, what) => {
  for (const end = Date.now() + 10_000; Date.now() < end;) {
    const value = await check();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`Timed out: ${what}`);
};
const isAlive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

// The real server with a running download, a tunnel and a connection that never ends.
for (const signal of ['SIGTERM', 'SIGINT']) {
  test(`${signal} ends the server and its programs, the job stays queued (#1529)`, async (t) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexumia-shutdown-'));
    const bin = path.join(dir, 'bin');
    const library = path.join(dir, 'library');
    for (const d of [bin, library]) fs.mkdirSync(d);
    const stub = (name, ...lines) =>
      fs.writeFileSync(path.join(bin, name), ['#!/bin/sh', ...lines, ''].join('\n'), {
        mode: 0o755,
      });
    const hang = (name) => [
      `echo $$ > "${path.join(dir, name)}.pid"`,
      'while :; do sleep 0.05; done',
    ];
    stub('yt-dlp', '[ "$1" = "--version" ] && exit 0', ...hang('yt-dlp'));
    stub('cloudflared', ...hang('cloudflared'));
    const pidOf = (name) =>
      until(() => {
        const file = path.join(dir, `${name}.pid`);
        return fs.existsSync(file) && Number(fs.readFileSync(file, 'utf-8'));
      }, `${name} runs`);

    const port = await freePort();
    const configFile = path.join(dir, 'config.json');
    fs.writeFileSync(
      configFile,
      JSON.stringify({ token: 'shutdown-test', directories: [library] }),
    );
    const { NODE_TEST_CONTEXT: _testContext, ...inherited } = process.env;
    const server = spawn(process.execPath, [serverEntry], {
      cwd: dir,
      env: {
        ...inherited,
        PATH: `${bin}${path.delimiter}${process.env.PATH}`,
        CONFIG_PATH: configFile,
        PORT: String(port),
        ENABLE_TUNNEL: 'true',
        ROOM_LISTENER: 'off',
      },
      stdio: 'ignore',
    });
    const exited = new Promise((resolve) =>
      server.on('exit', (code, exitSignal) => resolve({ code, exitSignal })),
    );
    t.after(() => {
      server.kill('SIGKILL');
      fs.rmSync(dir, { recursive: true, force: true });
    });
    const url = `http://127.0.0.1:${port}`;
    await until(
      () =>
        fetch(`${url}/health`).then(
          (r) => r.ok,
          () => false,
        ),
      'the server answers',
    );

    const res = await fetch(`${url}/api/usdb/download`, {
      method: 'POST',
      headers: { Authorization: 'Bearer shutdown-test', 'Content-Type': 'application/json' },
      body: JSON.stringify({ artist: 'A', title: 'B', youtubeUrl: 'https://youtu.be/aaaaaaaaaaa' }),
    });
    assert.strictEqual(res.status, 200);
    const pids = [await pidOf('yt-dlp'), await pidOf('cloudflared')];
    const open = net.connect(port, '127.0.0.1');
    open.on('error', () => {});
    open.write('POST /api/usdb/download HTTP/1.1\r\nHost: x\r\nContent-Length: 100\r\n\r\n');
    await new Promise((resolve) => setTimeout(resolve, 100));

    const start = Date.now();
    server.kill(signal);
    assert.deepStrictEqual(await exited, { code: 0, exitSignal: null });
    assert.ok(Date.now() - start < 4000, 'well before Docker kills it after 10 s');
    await until(() => !pids.some(isAlive), 'the programs end');

    const jobs = JSON.parse(fs.readFileSync(path.join(dir, 'melodiq-jobs.json'), 'utf-8'));
    assert.deepStrictEqual(
      jobs.download.map((j) => j.status),
      ['running'],
    );
  });
}
