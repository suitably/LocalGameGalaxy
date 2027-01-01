const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');

const NOTES = ': 0 4 60 La\n'.repeat(500);

test('GET /api/songs: ?txt=0 leaves the karaoke texts out of the list (#1446)', async (t) => {
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const { initialScan } = require('../dist/plugins/melodiq/services/scanner.js');

  const library = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-list-'));
  const addSong = (title, body) => {
    const dir = path.join(library, `Band - ${title}`);
    fs.mkdirSync(dir);
    fs.writeFileSync(
      path.join(dir, 'song.txt'),
      `#TITLE:${title}\n#ARTIST:Band\n#BPM:120\n${body}E\n`,
    );
  };
  addSong('Sung', NOTES);
  addSong('Stub', '');
  serverConfig.directories.push(library);
  t.after(() => {
    serverConfig.directories = serverConfig.directories.filter((d) => d !== library);
    fs.rmSync(library, { recursive: true, force: true });
  });

  const app = await createGalaxyServer({ port: 3000, activePlugins: ['melodiq'] });
  await initialScan();
  const headers = { Authorization: `Bearer ${serverConfig.token}` };
  const get = async (url) => (await app.request(url, { headers })).json();
  const find = (songs, title) => songs.find((s) => s.title === title);

  await t.test('without the text, but with whether there are notes', async () => {
    for (const url of ['/api/songs?txt=0', '/api/songs?all=1&txt=0']) {
      const songs = await get(url);
      assert.strictEqual(find(songs, 'Sung').hasNotes, true);
      assert.strictEqual(find(songs, 'Stub').hasNotes, false);
      assert.ok(songs.every((s) => !('txtContent' in s)));
      assert.ok(JSON.stringify(find(songs, 'Sung')).length < 1500);
    }
  });

  await t.test('compressed for who asks for it, page by page with the total (#2591)', async () => {
    const plain = await app.request('/api/songs?txt=0', { headers });
    assert.strictEqual(plain.headers.get('Content-Encoding'), null);
    const packed = await app.request('/api/songs?txt=0', {
      headers: { ...headers, 'Accept-Encoding': 'gzip, deflate, br' },
    });
    assert.strictEqual(packed.headers.get('Content-Encoding'), 'gzip');
    const text = zlib.gunzipSync(Buffer.from(await packed.arrayBuffer())).toString();
    assert.strictEqual(text, await plain.text());

    const page = await app.request('/api/songs?txt=0&limit=1&page=2', { headers });
    const total = Number(page.headers.get('X-Total-Count'));
    assert.strictEqual(total, (await get('/api/songs?txt=0')).length);
    assert.strictEqual((await page.json()).length, 1);
    assert.deepStrictEqual(await get(`/api/songs?txt=0&limit=1&page=${total + 1}`), []);
  });

  await t.test('older apps still get the text in the list', async () => {
    assert.ok(find(await get('/api/songs?all=1'), 'Sung').txtContent.includes(NOTES));
  });

  await t.test('a single song has its text, and no answer has the search text', async () => {
    const listed = find(await get('/api/songs?txt=0'), 'Sung');
    const song = await get(`/api/songs/${listed.id}`);
    assert.ok(song.txtContent.includes(NOTES));
    assert.ok(!('searchString' in song) && !('searchString' in listed));
    assert.strictEqual((await get('/api/songs?search=sung&txt=0')).length, 1);
  });
});
