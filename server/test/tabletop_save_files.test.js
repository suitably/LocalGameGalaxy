const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('Files of named table states (#1745, #1494, #1536)', async (t) => {
  const { serverConfig } = require('../dist/config.js');
  const store = require('../dist/plugins/tabletop/services/saveStore.js');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tabletop-save-files-'));
  serverConfig.tabletopDirectories = [dir];
  const states = path.join(serverConfig.tabletopSaveRoot, '.states');
  const saveFile = (id) => path.join(states, 'saves', `${id}.json`);
  const metaFile = (id) => path.join(states, 'saves-meta', `${id}.json`);
  const owner = { ownerId: 'o', ownerName: 'O' };
  const meta = (name, id) => ({ id, gameId: 'g', name, ...owner });
  const names = async () => (await store.listSaves('g')).map((s) => s.name).sort();
  const realReadFile = fs.promises.readFile;
  const realWarn = console.warn;
  t.after(() => {
    fs.promises.readFile = realReadFile;
    console.warn = realWarn;
    serverConfig.tabletopDirectories = [];
    fs.rmSync(dir, { recursive: true, force: true });
  });
  /** Runs `task`; returns the save files with a game state it read. */
  const statesReadBy = async (task) => {
    const read = [];
    fs.promises.readFile = (file, ...rest) => {
      if (path.dirname(String(file)) === path.join(states, 'saves')) read.push(String(file));
      return realReadFile(file, ...rest);
    };
    try {
      await task();
    } finally {
      fs.promises.readFile = realReadFile;
    }
    return read;
  };

  await t.test('a save read while a large one replaces it is complete', async () => {
    const big = (fill) => ({ text: fill.repeat(8 * 1024 * 1024) });
    const { id } = await store.writeSave(meta('Big'), big('a'));
    let writing = true;
    const overwrite = store.writeSave(meta('Big', id), big('b')).finally(() => (writing = false));
    let reads = 0;
    while (writing) {
      const save = await store.getSave(id);
      assert.ok(save, 'the save is never missing');
      reads++;
    }
    await overwrite;
    assert.ok(reads > 0);
    assert.strictEqual((await store.getSave(id)).game.text[0], 'b');
    const left = fs.readdirSync(path.join(states, 'saves')).filter((f) => f.endsWith('.tmp'));
    assert.deepStrictEqual(left, []);
    await store.deleteSave(id);
  });

  await t.test('a failed write keeps the old save and no temp file', async () => {
    const { id } = await store.writeSave(meta('Kept'), { v: 1 });
    const realRename = fs.promises.rename;
    fs.promises.rename = async () => {
      throw new Error('disk error');
    };
    try {
      await assert.rejects(store.writeSave(meta('Kept', id), { v: 2 }), /disk error/);
    } finally {
      fs.promises.rename = realRename;
    }
    assert.strictEqual((await store.getSave(id)).game.v, 1);
    assert.deepStrictEqual(fs.readdirSync(path.join(states, 'saves')), [`${id}.json`]);
    await store.deleteSave(id);
  });

  await t.test('listing does not read the game states', async () => {
    const a = await store.writeSave(meta('A'), { v: 1 });
    const read = await statesReadBy(async () => assert.deepStrictEqual(await names(), ['A']));
    assert.deepStrictEqual(read, []);
    await store.writeSave(meta('A2', a.id), { v: 2 });
    assert.deepStrictEqual(await names(), ['A2']);
    await store.deleteSave(a.id);
    assert.ok(!fs.existsSync(metaFile(a.id)));
  });

  await t.test('a save without a current meta copy is read once', async () => {
    const old = { id: 'old1', gameId: 'g', name: 'Old', ...owner, savedAt: 1, game: {} };
    fs.writeFileSync(saveFile('old1'), JSON.stringify(old));
    const first = await statesReadBy(async () => assert.deepStrictEqual(await names(), ['Old']));
    assert.deepStrictEqual(first, [saveFile('old1')]);
    const second = await statesReadBy(async () => assert.deepStrictEqual(await names(), ['Old']));
    assert.deepStrictEqual(second, []);
    // replaced by hand or by an older server version, which writes no meta copy
    fs.writeFileSync(saveFile('old1'), JSON.stringify({ ...old, name: 'Replaced' }));
    assert.deepStrictEqual(await names(), ['Replaced']);
    await store.deleteSave('old1');
  });

  await t.test('an unreadable save is logged once and does not hide the others', async () => {
    const warnings = [];
    console.warn = (...args) => warnings.push(args.join(' '));
    const { id } = await store.writeSave(meta('Good'), {});
    fs.writeFileSync(saveFile('broken'), '{"id":"brok');
    assert.deepStrictEqual(await names(), ['Good']);
    assert.deepStrictEqual(await names(), ['Good']);
    assert.strictEqual(warnings.length, 1);
    assert.match(warnings[0], /broken\.json/);
    await store.deleteSave(id);
  });
});
