const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { mapParallel } = require('../dist/utils/mapParallel.js');

test('mapParallel keeps the order and the limit', async () => {
  let running = 0;
  let most = 0;
  const result = await mapParallel([5, 1, 4, 2, 3], 2, async (n) => {
    most = Math.max(most, ++running);
    await new Promise((resolve) => setTimeout(resolve, n));
    running--;
    return n * 10;
  });
  assert.deepStrictEqual(result, [50, 10, 40, 20, 30]);
  assert.strictEqual(most, 2);
  assert.deepStrictEqual(await mapParallel([], 2, async (n) => n), []);
  await assert.rejects(
    mapParallel([1], 2, async () => {
      throw new Error('no');
    }),
    /no/,
  );
});

test('A library scan reads several folders at once (#1449)', async (t) => {
  const { serverConfig } = require('../dist/config.js');
  const scanner = require('../dist/plugins/melodiq/services/scanner.js');
  const library = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-scan-parallel-'));
  const inner = path.join(library, 'inner');
  fs.mkdirSync(inner);
  const titles = Array.from({ length: 20 }, (_, i) => `Song ${String(i).padStart(2, '0')}`);
  titles.forEach((title, i) => {
    const dir = path.join(i < 15 ? library : inner, title);
    fs.mkdirSync(dir);
    fs.writeFileSync(
      path.join(dir, 's.txt'),
      `#TITLE:${title}\n#ARTIST:A\n#BPM:300\n: 0 4 6 la\nE\n`,
    );
  });
  const realReadFile = fs.promises.readFile;
  // the inner directory is a library of its own: its songs are still listed once
  serverConfig.addDirectory(library);
  serverConfig.addDirectory(inner);
  t.after(() => {
    fs.promises.readFile = realReadFile;
    serverConfig.removeDirectory(library);
    serverConfig.removeDirectory(inner);
    fs.rmSync(library, { recursive: true, force: true });
  });

  let reading = 0;
  let most = 0;
  fs.promises.readFile = async (file, ...rest) => {
    if (!String(file).startsWith(library)) return realReadFile(file, ...rest);
    most = Math.max(most, ++reading);
    await new Promise((resolve) => setTimeout(resolve, 5));
    try {
      return await realReadFile(file, ...rest);
    } finally {
      reading--;
    }
  };
  await scanner.scanSongs();
  assert.ok(most > 1 && most <= 8 * 2, `${most} reads at once`);
  const songs = scanner.getSongCache();
  assert.deepStrictEqual(songs.map((s) => s.title).sort(), titles);
  const order = songs.map((s) => s.folder);
  assert.deepStrictEqual(order, [...order].sort());
  const ids = songs.map((s) => s.id);
  assert.strictEqual(new Set(ids).size, titles.length);

  await scanner.scanSongs();
  assert.deepStrictEqual(
    scanner.getSongCache().map((s) => s.id),
    ids,
  );
});
