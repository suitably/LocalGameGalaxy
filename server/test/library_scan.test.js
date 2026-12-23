const test = require('node:test');
const assert = require('node:assert');

const { createLibraryScan } = require('../dist/utils/libraryScan.js');

/** A scan whose "disk" is a Map (path -> text); `onReread` runs in the middle of a re-read. */
function fakeScan({ disk, onRead = () => {}, onReread = () => {} }) {
  const state = { list: [], rereads: [] };
  const scan = createLibraryScan({
    name: 'Test',
    read: async () => {
      const items = [...disk];
      await onRead(scan);
      return items;
    },
    reread: async (items, paths) => {
      state.rereads.push(paths);
      const fresh = paths.filter((p) => disk.has(p)).map((p) => [p, disk.get(p)]);
      await onReread(scan, state.rereads.length);
      return [...items.filter(([p]) => !paths.includes(p)), ...fresh];
    },
    commit: (items) => {
      state.list = items;
    },
  });
  return { scan, state };
}

test('a change during the re-read is read again too', async () => {
  const disk = new Map([
    ['a', 'old'],
    ['b', 'old'],
  ]);
  const change = (scan, path, text) => {
    disk.set(path, text);
    scan.noteChange(path);
  };
  const { scan, state } = fakeScan({
    disk,
    onRead: (s) => change(s, 'a', 'new'),
    onReread: (s, round) => {
      if (round === 1) change(s, 'a', 'newest');
    },
  });
  await scan.run();
  assert.deepStrictEqual(state.rereads, [['a'], ['a']]);
  assert.deepStrictEqual(Object.fromEntries(state.list), { a: 'newest', b: 'old' });
});

test('a change outside a scan is not read again', async () => {
  const { scan, state } = fakeScan({ disk: new Map([['a', 'x']]) });
  scan.noteChange('a');
  await scan.run();
  assert.deepStrictEqual(state.rereads, []);
});

test('a failed scan keeps the list and does not block later scans', async () => {
  let fail = false;
  const { scan, state } = fakeScan({
    disk: new Map([['a', 'x']]),
    onRead: () => {
      if (fail) throw new Error('disk gone');
    },
  });
  await scan.run();
  const before = state.list;
  fail = true;
  await assert.rejects(scan.run(), /disk gone/);
  await scan.runLogged();
  assert.strictEqual(state.list, before);
  assert.strictEqual(scan.isScanning(), false);
  fail = false;
  await scan.run();
  assert.notStrictEqual(state.list, before);
});

test('a scan asked for during a scan runs after it', async () => {
  let reads = 0;
  let second;
  const secondRead = new Promise((resolve) => (second = resolve));
  const { scan } = fakeScan({
    disk: new Map(),
    onRead: async (s) => {
      reads += 1;
      if (reads === 1) await s.run();
      else second();
    },
  });
  await scan.run();
  assert.strictEqual(reads, 1);
  await secondRead;
  assert.strictEqual(reads, 2);
});
