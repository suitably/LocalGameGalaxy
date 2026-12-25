// #1738, #1739: a new config.json is private, and the installer leaves the token to the server.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { writeConfigFile } = require('../dist/core/configFile.js');

const posixOnly = { skip: process.platform === 'win32' };
const modeOf = (file) => fs.statSync(file).mode & 0o777;

function tempDir(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lgg-new-config-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test(
  'a new config.json is readable by its owner only, an old one keeps its mode',
  posixOnly,
  (t) => {
    const file = path.join(tempDir(t), 'config.json');
    writeConfigFile(file, '{}');
    assert.strictEqual(modeOf(file), 0o600);
    fs.chmodSync(file, 0o640);
    writeConfigFile(file, '{"port":1}');
    assert.strictEqual(modeOf(file), 0o640);
  },
);

/** Runs quick-install.sh with a stand-in for the download; its "server" just ends. */
function install(t, env) {
  const dir = tempDir(t);
  const bin = path.join(dir, 'bin');
  const target = path.join(dir, 'install');
  fs.mkdirSync(bin);
  fs.writeFileSync(path.join(dir, 'start-server.sh'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  const pack = `#!/bin/sh\nfor last; do :; done\ntar -czf "$last" -C '${dir}' start-server.sh\n`;
  fs.writeFileSync(path.join(bin, 'curl'), pack, { mode: 0o755 });
  const run = spawnSync('bash', [path.resolve(__dirname, '../release-scripts/quick-install.sh')], {
    env: { PATH: `${bin}:${process.env.PATH}`, HOME: dir, INSTALL_DIR: target, ...env },
    encoding: 'utf-8',
    timeout: 20_000,
  });
  assert.strictEqual(run.status, 0, run.stdout + run.stderr);
  const file = path.join(target, 'config.json');
  return { file, config: JSON.parse(fs.readFileSync(file, 'utf-8')) };
}

test('the installer writes a private config.json without a token', posixOnly, (t) => {
  const { file, config } = install(t, {});
  assert.deepStrictEqual(config, { port: 3000, directories: ['./music'], allowedOrigins: ['*'] });
  assert.strictEqual(modeOf(file), 0o600);
});

test('the installer keeps a token it was given', posixOnly, (t) => {
  assert.strictEqual(install(t, { TOKEN: 'abc123' }).config.token, 'abc123');
});
