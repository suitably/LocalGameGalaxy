const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('numbers in the query string are bounded (#1752)', async (t) => {
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const { clampInt } = require('../dist/utils/helpers.js');
  const { addOrUpdateSongInCache } = require('../dist/plugins/melodiq/services/scanner.js');

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nexumia-query-'));
  const bin = path.join(tmp, 'bin');
  const library = path.join(tmp, 'library');
  fs.mkdirSync(bin);
  const app = await createGalaxyServer({ activePlugins: ['melodiq'] });
  serverConfig.addDirectory(library);
  const oldPath = process.env.PATH;
  t.after(() => {
    process.env.PATH = oldPath;
    serverConfig.removeDirectory(library);
    fs.rmSync(tmp, { recursive: true, force: true });
  });
  const get = (url) =>
    app.request(url, { headers: { Authorization: `Bearer ${serverConfig.token}` } });

  await t.test('clampInt', () => {
    const limit = (raw) => clampInt(raw, 5, 1, 25);
    assert.deepStrictEqual(
      [undefined, '', 'abc', '7', '0', '-5', '5000'].map(limit),
      [5, 5, 5, 7, 1, 1, 25],
    );
  });

  await t.test('GET /api/songs never counts from the end of the list', async () => {
    for (const name of ['A', 'B', 'C']) {
      const dir = path.join(library, `Band - ${name}`);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 's.mp3'), 'x');
      const txt = path.join(dir, 's.txt');
      fs.writeFileSync(txt, `#TITLE:${name}\n#ARTIST:Band\n#MP3:s.mp3\n#BPM:300\n: 0 4 60 la\nE\n`);
      await addOrUpdateSongInCache(txt);
    }
    const list = async (query) => {
      const res = await get(`/api/songs?${query}`);
      const titles = (await res.json()).map((s) => s.title);
      return [titles, res.headers.get('X-Page'), res.headers.get('X-Limit')];
    };
    assert.deepStrictEqual(await list('page=-1&limit=1'), [['A'], '1', '1']);
    assert.deepStrictEqual(await list('limit=-5'), [['A'], '1', '1']);
    assert.deepStrictEqual(await list('page=2&limit=2'), [['C'], '2', '2']);
    assert.deepStrictEqual(await list('limit=99999'), [['A', 'B', 'C'], '1', '10000']);
  });

  await t.test('GET /api/youtube/search asks for 25 results at most', async () => {
    const args = path.join(tmp, 'args');
    fs.writeFileSync(path.join(bin, 'yt-dlp'), `#!/bin/sh\necho "$@" > '${args}'\n`, {
      mode: 0o755,
    });
    process.env.PATH = `${bin}:${oldPath}`;
    assert.strictEqual((await get('/api/youtube/search?q=abba&limit=5000')).status, 200);
    assert.match(fs.readFileSync(args, 'utf8'), /ytsearch25:abba/);
  });
});
