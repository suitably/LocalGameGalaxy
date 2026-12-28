const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const NOTES = 1500;
const notes = Array.from({ length: NOTES }, (_, i) => `: ${i * 4} 4 60 La`).join('\n');
const txtOf = (title) => `#TITLE:${title}\n#ARTIST:Queen\n#BPM:120\n${notes}\nE\n`;
const posix = { skip: process.platform === 'win32' && 'needs POSIX modes and links' };

/** A song folder with `song.txt`; the failing disk is a replaced `fs.promises` method, as root is stopped by no mode. */
function songFolder(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-txt-'));
  const txt = path.join(dir, 'song.txt');
  fs.writeFileSync(txt, txtOf('Old'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return { dir, txt, read: () => fs.readFileSync(txt, 'utf-8') };
}

const { writeSongTxt, updateSongTxt } = require('../dist/plugins/melodiq/services/songTxtFile.js');
const { parseSongFile } = require('../dist/plugins/melodiq/services/scanner.js');

const failure = (code) => Object.assign(new Error(`${code}: failed`), { code });
const WRITERS = [
  ['writeSongTxt', (txt) => writeSongTxt(txt, txtOf('New'))],
  ['updateSongTxt', (txt) => updateSongTxt(txt, (now) => now.replace('Old', 'New'))],
];

for (const [name, write] of WRITERS) {
  test(`${name}: a full disk leaves the old text (#2273)`, async (t) => {
    const { dir, txt, read } = songFolder(t);
    const realWrite = fs.promises.writeFile;
    t.mock.method(fs.promises, 'writeFile', async (target, data, options) => {
      await realWrite(target, data.slice(0, 5000), options);
      throw failure('ENOSPC');
    });
    await assert.rejects(write(txt), { code: 'ENOSPC' });
    assert.strictEqual(read(), txtOf('Old'));
    assert.deepStrictEqual(fs.readdirSync(dir), ['song.txt']);
  });

  test(`${name}: a reader in the middle of the write gets the whole song (#2273)`, async (t) => {
    const { txt, read } = songFolder(t);
    const realWrite = fs.promises.writeFile;
    let seen;
    t.mock.method(fs.promises, 'writeFile', async (target, data, options) => {
      await realWrite(target, data.slice(0, 5000), options);
      seen = { song: await parseSongFile(txt), text: read() };
      await fs.promises.appendFile(target, data.slice(5000));
    });
    await write(txt);
    assert.strictEqual(seen.song?.title, 'Old');
    assert.strictEqual(seen.text, txtOf('Old'));
    assert.strictEqual(read(), txtOf('New'));
  });
}

test('Readers during many changes always get a whole song (#2273)', async (t) => {
  const { dir, txt } = songFolder(t);
  let writing = true;
  const broken = [];
  const reader = (async () => {
    while (writing) {
      const song = await parseSongFile(txt);
      if (!song?.txtContent.endsWith('\nE\n')) broken.push(song?.txtContent.length ?? null);
    }
  })();
  for (let i = 0; i < 100; i++) {
    await updateSongTxt(txt, (now) => now.replace(/#TITLE:.*/, `#TITLE:Song ${i}`));
  }
  writing = false;
  await reader;
  assert.deepStrictEqual(broken, []);
  assert.deepStrictEqual(fs.readdirSync(dir), ['song.txt']);
});

test('A changed text file keeps its mode, a new one gets the default', posix, async (t) => {
  const { dir, txt } = songFolder(t);
  for (const mode of [0o600, 0o664, 0o666]) {
    fs.chmodSync(txt, mode);
    await writeSongTxt(txt, txtOf('New'));
    assert.strictEqual(fs.statSync(txt).mode & 0o777, mode);
  }
  const added = path.join(dir, 'added.txt');
  await updateSongTxt(added, (now) => `${now}`);
  assert.strictEqual(fs.readFileSync(added, 'utf-8'), 'null');
  assert.strictEqual(fs.statSync(added).mode & 0o777, 0o666 & ~process.umask());
});

test('A linked text file is changed where it lies, the link stays', posix, async (t) => {
  const { dir, read } = songFolder(t);
  const other = songFolder(t);
  const link = path.join(dir, 'link.txt');
  fs.symlinkSync(other.txt, link);
  await writeSongTxt(link, txtOf('New'));
  assert.ok(fs.lstatSync(link).isSymbolicLink());
  assert.strictEqual(other.read(), txtOf('New'));
  assert.strictEqual(read(), txtOf('Old'));

  fs.rmSync(other.txt);
  await writeSongTxt(link, txtOf('Again'));
  assert.ok(fs.lstatSync(link).isSymbolicLink());
  assert.strictEqual(other.read(), txtOf('Again'));
});

test('A text file with the longest possible name can be changed', async (t) => {
  const { dir } = songFolder(t);
  const long = path.join(dir, `${'a'.repeat(251)}.txt`);
  fs.writeFileSync(long, txtOf('Old'));
  await writeSongTxt(long, txtOf('New'));
  assert.strictEqual(fs.readFileSync(long, 'utf-8'), txtOf('New'));
});

test('Where the file cannot be replaced, it is written in place', async (t) => {
  await t.test('the folder takes no new file', async (t2) => {
    const { dir, txt, read } = songFolder(t2);
    const realWrite = fs.promises.writeFile;
    t2.mock.method(fs.promises, 'writeFile', async (target, ...rest) => {
      if (target !== fs.realpathSync(txt)) throw failure('EACCES');
      return realWrite(target, ...rest);
    });
    await writeSongTxt(txt, txtOf('New'));
    assert.strictEqual(read(), txtOf('New'));
    assert.deepStrictEqual(fs.readdirSync(dir), ['song.txt']);
  });
  await t.test('the file is mounted alone', async (t2) => {
    const { dir, txt, read } = songFolder(t2);
    t2.mock.method(fs.promises, 'rename', async () => {
      throw failure('EBUSY');
    });
    await writeSongTxt(txt, txtOf('New'));
    assert.strictEqual(read(), txtOf('New'));
    assert.deepStrictEqual(fs.readdirSync(dir), ['song.txt']);
  });
  await t.test('its group is unknown in this Flatpak or container', posix, async (t2) => {
    const { dir, txt, read } = songFolder(t2);
    const target = fs.realpathSync(txt);
    const realStat = fs.promises.stat;
    t2.mock.method(fs.promises, 'stat', async (file) => {
      const stats = await realStat(file);
      if (file === target) stats.gid += 1;
      return stats;
    });
    const chown = t2.mock.method(fs.promises, 'chown', async () => {
      throw failure('EINVAL');
    });
    await writeSongTxt(txt, txtOf('New'));
    assert.ok(chown.mock.callCount() > 0);
    assert.strictEqual(read(), txtOf('New'));
    assert.deepStrictEqual(fs.readdirSync(dir), ['song.txt']);
  });
});

test('A read-only text file is not replaced', posix, async (t) => {
  const { txt, read } = songFolder(t);
  t.mock.method(fs.promises, 'access', async () => {
    throw failure('EACCES');
  });
  await assert.rejects(writeSongTxt(txt, txtOf('New')), { code: 'EACCES' });
  assert.strictEqual(read(), txtOf('Old'));
});
