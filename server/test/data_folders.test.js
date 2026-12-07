const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const {
  parseMountInfo,
  findMount,
  isOnPersistentMount,
  findUnmountedFolders,
  runsInContainer,
  checkDataFolders,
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
const mounts = parseMountInfo(MOUNTINFO);

test('parseMountInfo reads mount point and fs type, unescaping octal', () => {
  assert.strictEqual(mounts.length, 9);
  assert.deepStrictEqual(mounts[0], { mountPoint: '/', fsType: 'overlay' });
  assert.deepStrictEqual(mounts[3], { mountPoint: '/app/music', fsType: 'ext4' });
  assert.strictEqual(mounts[6].mountPoint, '/app/my songs');
});

test('findMount picks the deepest mount point and respects path boundaries', () => {
  assert.strictEqual(findMount('/app/music/Artist - Song', mounts).mountPoint, '/app/music');
  assert.strictEqual(findMount('/app/musicbox', mounts).mountPoint, '/');
  assert.strictEqual(findMount('/etc/hostsfolder', mounts).mountPoint, '/');
});

test('a folder under a volume or bind mount is persistent', () => {
  assert.strictEqual(isOnPersistentMount('/app/music', mounts), true);
  assert.strictEqual(isOnPersistentMount('/app/music/downloads', mounts), true);
  assert.strictEqual(isOnPersistentMount('/app/notes', mounts), true);
  assert.strictEqual(isOnPersistentMount('/app/my songs', mounts), true);
});

test('the container root and tmpfs mounts are not persistent', () => {
  assert.strictEqual(isOnPersistentMount('/music', mounts), false);
  assert.strictEqual(isOnPersistentMount('/app', mounts), false);
  assert.strictEqual(isOnPersistentMount('/app/scratch', mounts), false);
  assert.strictEqual(isOnPersistentMount('/dev/shm', mounts), false);
});

test('findUnmountedFolders reports the stale /music download folder of #942 once', () => {
  const folders = [
    { kind: 'library', path: '/music' },
    { kind: 'library', path: '/app/music' },
    { kind: 'download', path: '/music' },
    { kind: 'notes', path: '/app/notes' },
    { kind: 'tabletop', path: '/app/tabletop' },
    { kind: 'tabletop', path: '/app/tabletop/' },
    { kind: 'config', path: '/app/config' },
  ];
  assert.deepStrictEqual(findUnmountedFolders(folders, mounts), [
    { kind: 'library', path: '/music' },
    { kind: 'download', path: '/music' },
    { kind: 'tabletop', path: '/app/tabletop' },
  ]);
});

test('findUnmountedFolders follows symlinks into a mount', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nexumia-mount-'));
  try {
    const target = path.join(dir, 'real');
    const link = path.join(dir, 'link');
    fs.mkdirSync(target);
    fs.symlinkSync(target, link);
    const tmpMounts = [
      { mountPoint: '/', fsType: 'overlay' },
      { mountPoint: fs.realpathSync(target), fsType: 'ext4' },
    ];
    assert.deepStrictEqual(findUnmountedFolders([{ kind: 'download', path: link }], tmpMounts), []);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('runsInContainer detects Docker and Podman marker files', () => {
  assert.strictEqual(
    runsInContainer((p) => p === '/.dockerenv'),
    true,
  );
  assert.strictEqual(
    runsInContainer((p) => p === '/run/.containerenv'),
    true,
  );
  assert.strictEqual(
    runsInContainer(() => false),
    false,
  );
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
