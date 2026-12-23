// #1292, #1308: a config.json the server cannot use is never overwritten, and a save never leaves half a file.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const distConfig = path.resolve(__dirname, '../dist/config.js');
const serverEntry = path.resolve(__dirname, '../dist/index.js');
const TRAILING_COMMA =
  '{\n  "directories": ["/srv/music"],\n  "usdbPassword": "hunter2-secret",\n}\n';

function tempConfig(t, content) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'lgg-broken-config-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'config.json');
  if (content !== undefined) fs.writeFileSync(file, content);
  return file;
}

/** The environment of a server that knows only this config file. */
function configEnv(file, extra = {}) {
  const env = { ...process.env, CONFIG_PATH: file, ...extra };
  for (const key of ['SECURITY_TOKEN', 'TOKEN', 'PORT', 'MUSIC_DIR', 'DIRECTORIES']) {
    if (!(key in extra)) delete env[key];
  }
  return env;
}

/** Runs `script` in its own process, as loading config.js may end the process. */
const runNode = (file, args, extra) =>
  spawnSync(process.execPath, args, {
    env: configEnv(file, extra),
    cwd: path.dirname(file),
    encoding: 'utf-8',
    timeout: 20_000,
  });

const SAVE = `require(${JSON.stringify(distConfig)}).serverConfig.createApiKey('phone')`;

for (const [name, extra] of [
  ['without a token in the environment', {}],
  ['with SECURITY_TOKEN', { SECURITY_TOKEN: 'env-token' }],
]) {
  test(`a broken config.json survives the start ${name}`, (t) => {
    const file = tempConfig(t, TRAILING_COMMA);
    const run = runNode(file, [serverEntry], extra);
    assert.strictEqual(fs.readFileSync(file, 'utf-8'), TRAILING_COMMA);
    assert.strictEqual(run.status, 1);
    const lastLine = run.stderr.trim().split('\n').at(-1);
    assert.ok(lastLine.includes(file), lastLine);
    assert.match(lastLine, /line 4, column 1\b/);
    assert.ok(!(run.stdout + run.stderr).includes('hunter2'), 'no value of the file in the log');
  });

  test(`a broken config.json survives a save ${name}`, (t) => {
    const file = tempConfig(t, TRAILING_COMMA);
    runNode(file, ['-e', SAVE], extra);
    assert.strictEqual(fs.readFileSync(file, 'utf-8'), TRAILING_COMMA);
    assert.deepStrictEqual(fs.readdirSync(path.dirname(file)), ['config.json']);
  });
}

function manager(t, content) {
  const file = tempConfig(t, content);
  const saved = process.env.CONFIG_PATH;
  process.env.CONFIG_PATH = file;
  t.after(() => (process.env.CONFIG_PATH = saved));
  const { ConfigManager } = require(distConfig);
  return { file, create: () => new ConfigManager() };
}

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf-8'));

test('a manager whose reload failed does not save over the file', (t) => {
  const { file, create } = manager(t, '{"token":"t"}');
  const config = create();
  fs.writeFileSync(file, TRAILING_COMMA);
  assert.throws(() => config.loadConfig(), { name: 'ConfigFileError' });
  config.createApiKey('phone');
  assert.strictEqual(fs.readFileSync(file, 'utf-8'), TRAILING_COMMA);

  fs.writeFileSync(file, '{"token":"t"}');
  config.loadConfig();
  config.createApiKey('phone');
  assert.strictEqual(readJson(file).apiKeys.length, 1);
});

test('valid JSON that is no settings object is refused as well', (t) => {
  for (const content of ['null', '[]', '"text"', '{"token":"t","apiKeys":[null]}']) {
    const { file, create } = manager(t, content);
    assert.throws(create, { name: 'ConfigFileError' }, content);
    assert.strictEqual(fs.readFileSync(file, 'utf-8'), content);
  }
});

// #1308: these used to become empty lists, which the next save wrote to the file.
const WRONG_TYPES = [
  ['directories', '"/srv/secret-value"'],
  ['directories', '{"0":"/srv/secret-value"}'],
  ['directories', '["/srv/secret-value",5]'],
  ['tabletopDirectories', '"/srv/secret-value"'],
  ['tabletopDirectories', '[["/srv/secret-value"]]'],
  ['apiKeys', '{"id":"1","token":"secret-value"}'],
  ['apiKeys', '"secret-value"'],
  ['apiKeys', 'false'],
];

test('a list setting of the wrong type is named and stays in the file', (t) => {
  t.mock.method(console, 'error', () => {});
  for (const [setting, value] of WRONG_TYPES) {
    // Without a token the start itself saves; with one only a later change does.
    for (const token of ['', '"token":"t",']) {
      const content = `{${token}"${setting}":${value}}`;
      const { file, create } = manager(t, content);
      assert.throws(
        create,
        (e) => {
          assert.strictEqual(e.name, 'ConfigFileError');
          assert.ok(e.message.includes(`"${setting}"`), e.message);
          assert.ok(!e.message.includes('secret'), e.message);
          return true;
        },
        content,
      );
      assert.strictEqual(fs.readFileSync(file, 'utf-8'), content);

      fs.writeFileSync(file, '{"token":"t"}');
      const config = create();
      fs.writeFileSync(file, content);
      assert.throws(() => config.loadConfig(), { name: 'ConfigFileError' }, content);
      config.createApiKey('phone');
      assert.strictEqual(fs.readFileSync(file, 'utf-8'), content);
    }
  }
});

test('a song folder that is no list ends the start and stays in the file', (t) => {
  const content = '{"directories":"/srv/music","usdbPassword":"hunter2-secret"}';
  const file = tempConfig(t, content);
  const run = runNode(file, [serverEntry]);
  assert.strictEqual(fs.readFileSync(file, 'utf-8'), content);
  assert.strictEqual(run.status, 1);
  const lastLine = run.stderr.trim().split('\n').at(-1);
  assert.ok(lastLine.includes(file) && lastLine.includes('"directories"'), lastLine);
  assert.ok(!(run.stdout + run.stderr).includes('hunter2'), 'no value of the file in the log');
});

test('null means that a list setting is not set', (t) => {
  const { file, create } = manager(
    t,
    '{"token":"t","directories":null,"tabletopDirectories":null,"apiKeys":null}',
  );
  const config = create();
  assert.deepStrictEqual(config.apiKeys, []);
  config.addDirectory('/srv/music');
  config.createApiKey('phone');
  const saved = readJson(file);
  assert.deepStrictEqual(saved.directories, ['/srv/music']);
  assert.deepStrictEqual(saved.tabletopDirectories, []);
  assert.strictEqual(saved.apiKeys.length, 1);
});

test('the message gives the position of every kind of typo and no value of the file', (t) => {
  const cases = [
    ['{\n "token": secret-value\n}', 'line 2, column 11'],
    ['{\n "directories": ["/a",],\n "token": "secret-value"\n}', 'line 2, column 23'],
    ['{\n "token": "secret-value"\n "port": 1\n}', 'line 3, column 2'],
    ['{\n "directories": ["C:\\Music"], "token": "secret-value"\n}', 'line 2, column 22'],
    ['{\n "token": "secret-value', 'line 2, column 24'],
  ];
  for (const [content, position] of cases) {
    const { create } = manager(t, content);
    assert.throws(create, (e) => {
      assert.ok(e.message.includes(position), `${e.message} should name ${position}`);
      assert.ok(!e.message.includes('secret'), e.message);
      return true;
    });
  }
});

test('an empty file is a first start, a byte order mark is accepted', (t) => {
  const empty = manager(t, '\n');
  assert.strictEqual(empty.create().isFirstRun, true);
  assert.ok(readJson(empty.file).token);

  const bom = manager(t, '\uFEFF{"token":"from-notepad"}');
  assert.strictEqual(bom.create().token, 'from-notepad');
});

test('a save that fails half way keeps the old file', (t) => {
  const { file, create } = manager(t, '{"token":"t"}');
  const config = create();
  const before = fs.readFileSync(file, 'utf-8');
  t.mock.method(console, 'error', () => {});
  const write = fs.writeFileSync;
  t.mock.method(fs, 'writeFileSync', (target, data, options) => {
    write(target, String(data).slice(0, 10), options);
    throw Object.assign(new Error('disk full'), { code: 'ENOSPC' });
  });
  config.createApiKey('phone');
  assert.strictEqual(fs.readFileSync(file, 'utf-8'), before);
  assert.deepStrictEqual(fs.readdirSync(path.dirname(file)), ['config.json']);
});

test('a file that cannot be replaced (mounted alone into a container) is written in place', (t) => {
  const { file, create } = manager(t, '{"token":"t"}');
  const config = create();
  t.mock.method(fs, 'renameSync', () => {
    throw Object.assign(new Error('busy'), { code: 'EBUSY' });
  });
  config.createApiKey('phone');
  assert.strictEqual(readJson(file).apiKeys[0].name, 'phone');
  assert.deepStrictEqual(fs.readdirSync(path.dirname(file)), ['config.json']);
});

test(
  'a save keeps the file mode and a symbolic link',
  { skip: process.platform === 'win32' },
  (t) => {
    const { file, create } = manager(t, undefined);
    const real = path.join(path.dirname(file), 'real.json');
    fs.writeFileSync(real, '{"token":"t"}');
    fs.chmodSync(real, 0o600);
    fs.symlinkSync(real, file);
    create().createApiKey('phone');
    assert.ok(fs.lstatSync(file).isSymbolicLink());
    assert.strictEqual(readJson(real).apiKeys.length, 1);
    assert.strictEqual(fs.statSync(real).mode & 0o777, 0o600);
  },
);

test(
  'a save leaves a read-only file alone',
  // Root may write to any file, whatever its mode.
  { skip: process.getuid?.() === 0 },
  (t) => {
    const { file, create } = manager(t, '{"token":"t"}');
    fs.chmodSync(file, 0o444);
    create().createApiKey('phone');
    assert.strictEqual(fs.readFileSync(file, 'utf-8'), '{"token":"t"}');
    assert.deepStrictEqual(fs.readdirSync(path.dirname(file)), ['config.json']);
  },
);
