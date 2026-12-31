const test = require('node:test');
const assert = require('node:assert');
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

// The entrypoint of the server image (#1473), run for real: as root (sudo on CI) on folders in /tmp.
// What it does not show: the standard folders under /app and Docker itself; docker-publish.yml does.
const SCRIPT = path.join(__dirname, '../docker-entrypoint.sh');
const isRoot = process.getuid?.() === 0;
const asRoot = isRoot ? [] : ['sudo', '-n'];
const available =
  process.platform === 'linux' &&
  spawnSync('setpriv', ['--version']).status === 0 &&
  (isRoot || spawnSync('sudo', ['-n', 'true']).status === 0);
const options = { skip: available ? false : 'needs Linux with setpriv and root or sudo' };

const run = (...command) => {
  const [file, ...args] = [...asRoot, ...command];
  return execFileSync(file, args, { encoding: 'utf-8', cwd: '/' });
};
/** A copy every user can read; the checkout may lie in a private home folder. */
const script = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'entrypoint-script-')), 'run.sh');
fs.copyFileSync(SCRIPT, script);
fs.chmodSync(path.dirname(script), 0o755);
test.after(() => fs.rmSync(path.dirname(script), { recursive: true }));
const entrypoint = (env, ...command) =>
  run('env', ...Object.entries(env).map(([k, v]) => `${k}=${v}`), 'sh', script, ...command);
const ownerOf = (file) => fs.lstatSync(file).uid;

/** Creates `<tmp>/<name>` with one file per folder, owned by `uid`. */
function makeFolders(t, owners) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'entrypoint-'));
  fs.chmodSync(root, 0o755);
  t.after(() => run('rm', '-rf', root));
  return Object.entries(owners).map(([name, uid]) => {
    const dir = path.join(root, name);
    fs.mkdirSync(dir);
    fs.writeFileSync(path.join(dir, 'file'), 'data');
    run('chown', '-R', `${uid}:${uid}`, dir);
    return dir;
  });
}

test('root hands its files over and the command runs as uid 1000', options, (t) => {
  const [config, music] = makeFolders(t, { config: 0, 'my music': 0 });
  const env = { CONFIG_PATH: `${config}/config.json`, MUSIC_DIR: ` ${music} ,/does/not/exist` };
  const out = entrypoint(
    env,
    'sh',
    '-c',
    'id -u; id -G; echo new > "$0/new"; grep NoNew /proc/self/status',
    config,
  );

  assert.match(out, /^1000\n1000\nNoNewPrivs:\t1$/m);
  for (const dir of [config, music]) {
    assert.strictEqual(ownerOf(dir), 1000);
    assert.strictEqual(ownerOf(path.join(dir, 'file')), 1000);
  }
  assert.strictEqual(ownerOf(path.join(config, 'new')), 1000);
});

test('a library of another user stays theirs and decides who the server is', options, (t) => {
  const [config, music, notes] = makeFolders(t, { config: 0, music: 4321, notes: 4322 });
  const env = { CONFIG_PATH: `${config}/config.json`, MUSIC_DIR: music, NOTES_DIR: notes };

  assert.match(entrypoint(env, 'id', '-u'), /^4321$/m);
  assert.strictEqual(ownerOf(path.join(music, 'file')), 4321);
  assert.strictEqual(ownerOf(path.join(config, 'file')), 4321);
  assert.strictEqual(ownerOf(path.join(notes, 'file')), 4322);
});

test('the owner of config.json stays the user when the library changes hands', options, (t) => {
  const [config, music] = makeFolders(t, { config: 0, music: 0 });
  const file = path.join(config, 'config.json');
  const env = { CONFIG_PATH: file, MUSIC_DIR: music };
  entrypoint(env, 'sh', '-c', 'umask 077; echo {} > "$0"', file);
  run('chown', '-R', '4321:4321', music);

  assert.match(entrypoint(env, 'sh', '-c', 'id -u; cat "$0"', file), /^1000\n\{\}$/m);
  assert.strictEqual(ownerOf(path.join(music, 'file')), 4321);
});

test('symbolic links in a data folder are not followed', options, (t) => {
  const [music, outside] = makeFolders(t, { music: 0, outside: 0 });
  run('ln', '-s', path.join(outside, 'file'), path.join(music, 'link'));
  entrypoint({ MUSIC_DIR: music }, 'true');

  assert.strictEqual(ownerOf(path.join(music, 'link')), 1000);
  assert.strictEqual(ownerOf(path.join(outside, 'file')), 0);
});

test('started as another user (`user:` in compose) it changes nothing', options, (t) => {
  const [music] = makeFolders(t, { music: 0 });
  const out = run(
    ...['setpriv', '--reuid=4321', '--regid=4321', '--clear-groups', 'env', `MUSIC_DIR=${music}`],
    ...['HOME=/', 'sh', script, 'sh', '-c', 'id -u; echo "$HOME"'],
  );

  assert.strictEqual(out, '4321\n/tmp\n');
  assert.strictEqual(ownerOf(path.join(music, 'file')), 0);
});

test('rootless Docker: root is the user who started it and keeps their files', options, (t) => {
  const [music] = makeFolders(t, { music: 0 });
  const out = run(
    'unshare',
    '--map-root-user',
    'env',
    `MUSIC_DIR=${music}`,
    'sh',
    script,
    'id',
    '-u',
  );

  assert.strictEqual(out, '0\n');
  assert.strictEqual(ownerOf(path.join(music, 'file')), 0);
});
