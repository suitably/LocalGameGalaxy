const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');

const MB = 1024 * 1024;

test('Uploads are refused by size and written as a stream (#1533)', async (t) => {
  const { serve } = require('@hono/node-server');
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const { addOrUpdateSongInCache } = require('../dist/plugins/melodiq/services/scanner.js');

  const library = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-uploads-'));
  const dir = path.join(library, 'Band - Song');
  fs.mkdirSync(dir);
  const txtPath = path.join(dir, 's.txt');
  fs.writeFileSync(txtPath, '#TITLE:Song\n#ARTIST:Band\n#BPM:300\n: 0 4 60 la\nE\n');
  const app = await createGalaxyServer({ port: 3000, activePlugins: ['melodiq'] });
  serverConfig.addDirectory(library);
  const { id } = await addOrUpdateSongInCache(txtPath);
  const server = await new Promise((resolve) => {
    const s = serve({ fetch: app.fetch, port: 0, hostname: '127.0.0.1' }, () => resolve(s));
  });
  t.after(() => {
    server.closeAllConnections();
    server.close();
    serverConfig.removeDirectory(library);
    fs.rmSync(library, { recursive: true, force: true });
  });
  const url = (route) => `http://127.0.0.1:${server.address().port}/api/songs/${id}/${route}`;
  const headers = { Authorization: `Bearer ${serverConfig.token}` };
  const hiddenFiles = () => fs.readdirSync(dir).filter((f) => f.startsWith('.'));

  for (const [route, size] of [
    ['files', 302 * MB],
    ['video', 2050 * MB],
  ]) {
    await t.test(`${route}: too large answers 413 before the body is sent`, async () => {
      const status = await new Promise((resolve, reject) => {
        const req = http.request(url(route), {
          method: 'POST',
          headers: {
            ...headers,
            'Content-Type': 'multipart/form-data; boundary=x',
            'Content-Length': size,
          },
        });
        req.on('response', (res) => {
          resolve(res.statusCode);
          req.destroy();
        });
        req.on('error', reject);
        req.flushHeaders();
      });
      assert.strictEqual(status, 413);
    });
  }

  await t.test('stored files are complete and leave no temp file', async () => {
    const bytes = Buffer.alloc(5 * MB, 'nexumia');
    const post = async (route, field, name) => {
      const form = new FormData();
      form.set(field, new File([bytes], name));
      const res = await fetch(url(route), { method: 'POST', headers, body: form });
      assert.strictEqual(res.status, 200, await res.clone().text());
      return res.json();
    };
    const { video } = await post('video', 'video', 'clip.mp4');
    const { file } = await post('files', 'file', 'take.mp3');
    const { file: second } = await post('files', 'file', 'take.mp3');
    assert.notStrictEqual(second, file);
    for (const name of [video, file, second]) {
      assert.ok(fs.readFileSync(path.join(dir, name)).equals(bytes), name);
    }
    assert.deepStrictEqual(hiddenFiles(), []);
  });

  await t.test('a failed upload leaves nothing behind', async () => {
    const { storeUpload } = require('../dist/plugins/melodiq/services/uploadedFile.js');
    const before = fs.readdirSync(dir);
    await assert.rejects(
      storeUpload(dir, new File(['x'], 'a.mp3'), async () => {
        throw new Error('disk full');
      }),
      /disk full/,
    );
    assert.deepStrictEqual(fs.readdirSync(dir), before);
  });
});
