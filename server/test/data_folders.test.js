const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const {
  checkDataFolders,
  warnReadOnlyDataFolders,
  warnUnmountedDataFolders,
} = require('../dist/core/dataFolders.js');

// Trimmed /proc/self/mountinfo of `nexumia-server` with ./music:/app/music and ./config:/app/config.
const MOUNTINFO = [
  '612 540 0:52 / / rw,relatime master:310 - overlay overlay rw,lowerdir=/var/lib/docker/l1,upperdir=/var/lib/docker/u1',
  '613 612 0:55 / /proc rw,nosuid,nodev,noexec,relatime - proc proc rw',
  '614 612 0:56 / /dev rw,nosuid - tmpfs tmpfs rw,size=65536k,mode=755',
  '620 612 8:1 /srv/nexumia/music /app/music rw,relatime - ext4 /dev/sda1 rw',
  '621 612 8:1 /srv/nexumia/config /app/config rw,relatime - ext4 /dev/sda1 rw',
  '622 612 8:1 /var/lib/docker/volumes/abc/_data /app/notes rw,relatime - ext4 /dev/sda1 rw',
  '623 612 8:1 /srv/my\\040songs /app/my\\040songs rw,relatime - ext4 /dev/sda1 rw',
  '624 612 0:60 / /app/scratch rw - tmpfs tmpfs rw',
  '625 612 8:1 /srv/hosts /etc/hosts rw,relatime - ext4 /dev/sda1 rw',
  '',
].join('\n');
/** Paths of the folders that a container with MOUNTINFO would report. */
const unmounted = (folders, mountinfo = MOUNTINFO) =>
  checkDataFolders(folders, true, () => mountinfo).unmounted;
const paths = (...dirs) => dirs.map((dir) => ({ kind: 'library', path: dir }));

test('a folder under a volume or bind mount is persistent', () => {
  assert.deepStrictEqual(
    unmounted(paths('/app/music', '/app/music/downloads', '/app/notes', '/app/config')),
    [],
  );
});

test('octal escapes in mount points are decoded', () => {
  assert.deepStrictEqual(unmounted(paths('/app/my songs', '/app/my songs/x')), []);
});

test('the container root and tmpfs mounts are not persistent', () => {
  assert.deepStrictEqual(
    unmounted(paths('/music', '/app', '/app/scratch', '/dev/shm')),
    paths('/music', '/app', '/app/scratch', '/dev/shm'),
  );
});

test('mount points match whole path segments only', () => {
  assert.deepStrictEqual(
    unmounted(paths('/app/musicbox', '/etc/hostsfolder')),
    paths('/app/musicbox', '/etc/hostsfolder'),
  );
});

test('the deepest mount wins: tmpfs under a volume is not persistent', () => {
  const nested = `${MOUNTINFO}626 620 0:61 / /app/music/cache rw - tmpfs tmpfs rw\n`;
  assert.deepStrictEqual(
    unmounted(paths('/app/music/cache/x', '/app/music/y'), nested),
    paths('/app/music/cache/x'),
  );
});

test('the stale /music download folder of #942 is reported once per kind', () => {
  const folders = [
    { kind: 'library', path: '/music' },
    { kind: 'library', path: '/app/music' },
    { kind: 'download', path: '/music' },
    { kind: 'notes', path: '/app/notes' },
    { kind: 'tabletop', path: '/app/tabletop' },
    { kind: 'tabletop', path: '/app/tabletop/' },
    { kind: 'config', path: '/app/config' },
  ];
  assert.deepStrictEqual(unmounted(folders), [
    { kind: 'library', path: '/music' },
    { kind: 'download', path: '/music' },
    { kind: 'tabletop', path: '/app/tabletop' },
  ]);
});

test('symlinks into a mount are followed', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexumia-mount-'));
  try {
    const target = path.join(dir, 'real');
    const link = path.join(dir, 'link');
    fs.mkdirSync(target);
    fs.symlinkSync(target, link);
    const mountinfo = [
      '1 0 0:1 / / rw - overlay overlay rw',
      `2 1 8:1 /x ${fs.realpathSync(target)} rw - ext4 /dev/sda1 rw`,
    ].join('\n');
    assert.deepStrictEqual(unmounted([{ kind: 'download', path: link }], mountinfo), []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('checkDataFolders checks nothing outside a container or without mountinfo', () => {
  const folders = [{ kind: 'download', path: '/music' }];
  let read = false;
  const outside = checkDataFolders(folders, false, () => {
    read = true;
    return MOUNTINFO;
  });
  assert.deepStrictEqual(outside, { container: false, unmounted: [] });
  assert.strictEqual(read, false);
  const unreadable = checkDataFolders(folders, true, () => {
    throw new Error('ENOENT');
  });
  assert.deepStrictEqual(unreadable, { container: true, unmounted: [] });
  assert.deepStrictEqual(
    checkDataFolders(folders, true, () => MOUNTINFO),
    {
      container: true,
      unmounted: folders,
    },
  );
});

test('warnUnmountedDataFolders logs one warning per unmounted folder and none for mounted ones', (t) => {
  const warn = t.mock.method(console, 'warn', () => {});
  const check = (folders) => checkDataFolders(folders, true, () => MOUNTINFO);
  warnUnmountedDataFolders(
    [
      { kind: 'download', path: '/music' },
      { kind: 'library', path: '/app/music' },
    ],
    check,
  );
  assert.strictEqual(warn.mock.callCount(), 1);
  assert.match(
    warn.mock.calls[0].arguments[0],
    /download folder \/music is not on a Docker volume/,
  );
  warnUnmountedDataFolders([{ kind: 'library', path: '/app/music' }], check);
  assert.strictEqual(warn.mock.callCount(), 1);
});

test('folders the server may not write to are named once, in a container only (#1473)', (t) => {
  const warn = t.mock.method(console, 'warn', () => {});
  const [a, b] = ['a', 'b'].map((name) => fs.mkdtempSync(path.join(os.tmpdir(), `ro-${name}-`)));
  t.after(() => [a, b].forEach((dir) => fs.rmSync(dir, { recursive: true })));
  const folders = [...paths(a, b, '/does/not/exist'), { kind: 'download', path: a }];
  const onlyB = (dir) => dir === b;

  assert.deepStrictEqual(warnReadOnlyDataFolders(folders, true, onlyB), [a]);
  assert.strictEqual(warn.mock.callCount(), 1);
  assert.match(warn.mock.calls[0].arguments[0], new RegExp(`cannot write to ${a}`));
  assert.deepStrictEqual(warnReadOnlyDataFolders(folders, false, onlyB), []);
});
