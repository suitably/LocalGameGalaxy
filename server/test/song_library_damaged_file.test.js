const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const MODULE = '../dist/plugins/melodiq/services/songLibrary.js';

test('A library file that cannot be used is not replaced by an empty one (#1744)', async (t) => {
  const { melodiqStateDir } = require('../dist/plugins/melodiq/services/stateDir.js');
  const dir = melodiqStateDir();
  const file = path.join(dir, 'melodiq-library.json');
  const stored = JSON.stringify({ version: 1, favorites: { me: ['s1', 's2'] }, playlists: [] });
  const brokenCopies = () => fs.readdirSync(dir).filter((f) => f.includes('.broken-'));
  const errors = [];
  const realError = console.error;
  const realReadFileSync = fs.readFileSync;
  console.error = (...args) => errors.push(args.join(' '));
  t.after(() => {
    console.error = realError;
    fs.readFileSync = realReadFileSync;
  });
  /** The module as after a server start. */
  const restart = () => {
    delete require.cache[require.resolve(MODULE)];
    errors.length = 0;
    return require(MODULE);
  };

  await t.test('no file yet: starts empty without an error', () => {
    const library = restart();
    assert.deepStrictEqual(library.getFavorites('me'), []);
    assert.deepStrictEqual(errors, []);
  });

  await t.test('a truncated file is kept as a copy', () => {
    const half = stored.slice(0, 40);
    fs.writeFileSync(file, half);
    const library = restart();
    assert.deepStrictEqual(library.setFavorite('me', 'new', true), ['new']);
    const copies = brokenCopies();
    assert.strictEqual(copies.length, 1);
    assert.strictEqual(fs.readFileSync(path.join(dir, copies[0]), 'utf-8'), half);
    assert.match(errors.join('\n'), /is damaged/);
    assert.deepStrictEqual(JSON.parse(fs.readFileSync(file, 'utf-8')).favorites, { me: ['new'] });
    fs.rmSync(path.join(dir, copies[0]));
  });

  await t.test('valid JSON that is no library is kept too', () => {
    fs.writeFileSync(file, 'null');
    assert.deepStrictEqual(restart().getFavorites('me'), []);
    assert.strictEqual(brokenCopies().length, 1);
  });

  await t.test('a file that cannot be read stays; the next request tries again', () => {
    fs.writeFileSync(file, stored);
    const library = restart();
    fs.readFileSync = (target, ...rest) => {
      if (target === file) throw Object.assign(new Error('EACCES'), { code: 'EACCES' });
      return realReadFileSync(target, ...rest);
    };
    assert.throws(() => library.setFavorite('me', 'new', true), /EACCES/);
    fs.readFileSync = realReadFileSync;
    assert.strictEqual(fs.readFileSync(file, 'utf-8'), stored);
    assert.deepStrictEqual(library.setFavorite('me', 'new', true), ['new', 's1', 's2']);
  });

  await t.test('a failed write leaves the old file', () => {
    fs.writeFileSync(file, stored);
    const library = restart();
    const realRename = fs.renameSync;
    fs.renameSync = () => {
      throw new Error('disk error');
    };
    try {
      assert.throws(() => library.setFavorite('me', 'new', true), /could not be saved/);
    } finally {
      fs.renameSync = realRename;
    }
    assert.strictEqual(fs.readFileSync(file, 'utf-8'), stored);
    assert.match(errors.join('\n'), /Failed to save/);
  });
});
