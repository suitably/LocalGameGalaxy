const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('server utils audit', async (t) => {
  await t.test(
    'LS-09 copySongFiles never treats two different large files of equal size as identical',
    async () => {
      const { copySongFiles } = require('../dist/plugins/melodiq/services/songFileCopy.js');
      const src = fs.mkdtempSync(path.join(os.tmpdir(), 'copy-audit-src-'));
      const dst = fs.mkdtempSync(path.join(os.tmpdir(), 'copy-audit-dst-'));
      try {
        const size = 33 * 1024 * 1024;
        fs.writeFileSync(path.join(src, 'take.mp3'), Buffer.alloc(size, 1));
        fs.writeFileSync(path.join(dst, 'take.mp3'), Buffer.alloc(size, 2));
        const rec = { file: 'take.mp3', path: path.join(src, 'take.mp3'), mtimeMs: 0 };
        await copySongFiles([], [rec], dst);
        const stored = fs.readdirSync(dst).map((f) => fs.readFileSync(path.join(dst, f))[0]);
        assert.ok(stored.includes(1), 'the source recording was dropped because the sizes match');
      } finally {
        fs.rmSync(src, { recursive: true, force: true });
        fs.rmSync(dst, { recursive: true, force: true });
      }
    },
  );

  await t.test('LS-14 resolveSecurePath accepts files under a filesystem root directory', () => {
    const { resolveSecurePath } = require('../dist/utils/helpers.js');
    const file = path.join(os.tmpdir(), 'audit-root-file.txt');
    fs.writeFileSync(file, 'x');
    try {
      const root = path.parse(file).root;
      assert.strictEqual(resolveSecurePath(file, [root]), file);
    } finally {
      fs.rmSync(file, { force: true });
    }
  });

  await t.test('LS-15 resolveSecurePath rejects a symlink that leaves the library', () => {
    const { resolveSecurePath } = require('../dist/utils/helpers.js');
    const lib = fs.mkdtempSync(path.join(os.tmpdir(), 'secure-audit-lib-'));
    const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'secure-audit-out-'));
    try {
      fs.writeFileSync(path.join(outside, 'secret.txt'), 'secret');
      fs.symlinkSync(path.join(outside, 'secret.txt'), path.join(lib, 'link.mp3'));
      assert.strictEqual(resolveSecurePath(path.join(lib, 'link.mp3'), [lib]), null);
    } finally {
      fs.rmSync(lib, { recursive: true, force: true });
      fs.rmSync(outside, { recursive: true, force: true });
    }
  });
});
