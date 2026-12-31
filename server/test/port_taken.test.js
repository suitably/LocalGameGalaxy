// #2457: a port the server cannot use ends the start with one sentence, not with a stack trace.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn, spawnSync } = require('node:child_process');

const serverEntry = path.resolve(__dirname, '../dist/index.js');

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lgg-port-taken-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

/** Another program on a port of its own; answers that port. */
async function occupyPort(t) {
  const other = net.createServer();
  await new Promise((resolve) => other.listen(0, resolve));
  t.after(() => other.close());
  return other.address().port;
}

/** Runs the real server until it ends by itself. */
async function runServer(dir, config, extraEnv = {}) {
  const file = path.join(dir, 'config.json');
  fs.writeFileSync(file, JSON.stringify({ token: 'port-test', ...config }));
  const { NODE_TEST_CONTEXT: _testContext, PORT: _port, ...inherited } = process.env;
  const server = spawn(process.execPath, [serverEntry], {
    cwd: dir,
    env: { ...inherited, CONFIG_PATH: file, ROOM_LISTENER: 'off', ...extraEnv },
    timeout: 20_000,
  });
  let stderr = '';
  let output = '';
  server.stdout.on('data', (chunk) => (output += chunk));
  server.stderr.on('data', (chunk) => {
    output += chunk;
    stderr += chunk;
  });
  const code = await new Promise((resolve) => server.on('close', resolve));
  return { file, code, output, lastLine: stderr.trim().split('\n').at(-1) };
}

test('a taken port from config.json is named together with the file', async (t) => {
  const port = await occupyPort(t);
  const run = await runServer(tempDir(t), { port });
  assert.strictEqual(run.code, 1, run.output);
  assert.ok(run.lastLine.includes(`Port ${port} is already in use`), run.output);
  assert.ok(run.lastLine.includes(`another "port" in ${run.file}`), run.output);
  assert.doesNotMatch(run.output, /^\s+at |Emitted 'error' event/m);
});

test('a taken port from the environment does not send the owner to config.json', async (t) => {
  const port = await occupyPort(t);
  const run = await runServer(tempDir(t), { port: 1 }, { PORT: String(port) });
  assert.strictEqual(run.code, 1, run.output);
  assert.ok(run.lastLine.includes(`Port ${port} is already in use`), run.output);
  assert.match(run.lastLine, /another PORT in the environment/);
  assert.ok(!run.lastLine.includes(run.file), run.output);
});

test(
  'the room listener does not start next to a taken port',
  { skip: process.platform === 'win32' },
  async (t) => {
    const dir = tempDir(t);
    const started = path.join(dir, 'started');
    const helper = path.join(dir, 'helper');
    fs.writeFileSync(helper, `#!/bin/sh\n: > '${started}'\n`, { mode: 0o755 });
    const env = { ROOM_LISTENER: '', ROOM_LISTENER_BIN: helper };
    const run = await runServer(dir, { port: await occupyPort(t) }, env);
    assert.strictEqual(run.code, 1, run.output);
    // It would run on by itself for a moment, as its parent ends at once.
    await new Promise((resolve) => setTimeout(resolve, 300));
    assert.ok(!fs.existsSync(started));
  },
);

test('a port that needs more rights is said to, other errors keep their trace', () => {
  const { listenErrorMessage } = require('../dist/core/listenError.js');
  const failed = (code) => Object.assign(new Error(code), { code, syscall: 'listen' });
  assert.match(
    listenErrorMessage(failed('EACCES'), 80, '"port" in /srv/config.json'),
    /port 80\b.*more rights.*another "port" in \/srv\/config\.json/,
  );
  assert.strictEqual(listenErrorMessage(failed('EADDRNOTAVAIL'), 80, 'PORT'), null);
  const later = Object.assign(new Error('x'), { code: 'EACCES', syscall: 'open' });
  assert.strictEqual(listenErrorMessage(later, 80, 'PORT'), null);
});

for (const [script, binary] of [
  ['start-server.sh', 'nexumia-server-linux'],
  ['start-server.command', 'nexumia-server-macos'],
]) {
  test(
    `${script} starts the server although another program has port 3000`,
    { skip: process.platform === 'win32' },
    (t) => {
      const dir = tempDir(t);
      const bin = path.join(dir, 'bin');
      fs.mkdirSync(bin);
      const program = (file, body) =>
        fs.writeFileSync(file, `#!/bin/sh\n${body}\n`, { mode: 0o755 });
      fs.copyFileSync(
        path.resolve(__dirname, '../release-scripts', script),
        path.join(dir, script),
      );
      program(path.join(dir, binary), 'echo server runs; exit 7');
      program(path.join(bin, 'lsof'), 'echo 999999');
      // The only PATH, so that the script finds no terminal program to open.
      program(path.join(bin, 'dirname'), `echo '${dir}'`);
      const run = spawnSync('/bin/bash', [path.join(dir, script)], {
        env: { PATH: bin },
        input: '\n',
        encoding: 'utf-8',
        timeout: 20_000,
      });
      assert.match(run.stdout, /server runs/);
      assert.strictEqual(run.status, 7, run.stdout + run.stderr);
    },
  );
}
