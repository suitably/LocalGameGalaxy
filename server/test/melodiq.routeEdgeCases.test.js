const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const TXT = '#TITLE:Hit\n#ARTIST:Band\n#MP3:Band - Hit.mp3\n#BPM:120\n: 0 4 60 La\nE\n';
const mk = (prefix) => fs.mkdtempSync(path.join(os.tmpdir(), prefix));

test('melodiq audit', async (t) => {
  process.env.NOTES_DIR = mk('melodiq-audit-notes-');
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const {
    getSongCache,
    scanSongs,
    isScanning,
  } = require('../dist/plugins/melodiq/services/scanner.js');
  const rescan = async () => {
    while (isScanning()) await new Promise((r) => setTimeout(r, 20));
    await scanSongs();
  };
  const app = await createGalaxyServer({ port: 0, activePlugins: ['melodiq'] });
  const master = { Authorization: `Bearer ${serverConfig.token}` };
  const guest = serverConfig.createApiKey('Audit guest', false, false);
  const guestAuth = { Authorization: `Bearer ${guest.token}` };
  const dirs = [];
  t.after(() => {
    serverConfig.deleteApiKey(guest.id);
    for (const d of dirs) {
      serverConfig.directories.splice(serverConfig.directories.indexOf(d), 1);
    }
  });
  const jsonReq = (method, body, headers) => ({
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });

  await t.test(
    'LS-05 an API key without management rights cannot add library directories',
    async () => {
      const outside = mk('melodiq-audit-outside-');
      try {
        const res = await app.request(
          '/api/config/directories',
          jsonReq('POST', { path: outside }, guestAuth),
        );
        assert.strictEqual(res.status, 403);
        assert.ok(
          !serverConfig.directories.includes(outside),
          'directory was added by a guest key',
        );
      } finally {
        const i = serverConfig.directories.indexOf(outside);
        if (i >= 0) serverConfig.directories.splice(i, 1);
        fs.rmSync(outside, { recursive: true, force: true });
      }
    },
  );

  await t.test('LS-06 /media clamps a range past the end and honours a suffix range', async () => {
    const lib = mk('melodiq-audit-media-');
    dirs.push(lib);
    serverConfig.directories.push(lib);
    const file = path.join(lib, 'a.mp3');
    fs.writeFileSync(file, '0123456789');
    const url = `/media?path=${encodeURIComponent(file)}`;
    const past = await app.request(url, { headers: { ...master, Range: 'bytes=0-999' } });
    assert.strictEqual(past.headers.get('content-range'), 'bytes 0-9/10');
    assert.strictEqual(past.headers.get('content-length'), '10');
    await past.text();
    const suffix = await app.request(url, { headers: { ...master, Range: 'bytes=-4' } });
    assert.strictEqual(suffix.status, 206);
    assert.strictEqual(await suffix.text(), '6789');
  });

  await t.test(
    'LS-07 deleting a loose song never removes a library root given with a trailing slash',
    async () => {
      const lib = mk('melodiq-audit-root-');
      dirs.push(lib + '/');
      fs.writeFileSync(path.join(lib, 'keep.txt.bak'), 'unrelated');
      fs.writeFileSync(path.join(lib, 'Band - Hit.txt'), TXT);
      serverConfig.directories.push(lib + '/');
      await rescan();
      const song = getSongCache().find((s) => s.folder === lib && s.title === 'Hit');
      assert.ok(song, 'loose song scanned');
      await app.request(`/api/songs/${song.id}`, { method: 'DELETE', headers: master });
      assert.ok(fs.existsSync(lib), 'library root was removed');
      assert.ok(
        fs.existsSync(path.join(lib, 'keep.txt.bak')),
        'unrelated file in the library root was removed',
      );
    },
  );

  await t.test('LS-08 a video upload cannot overwrite the song .txt', async () => {
    const lib = mk('melodiq-audit-video-');
    dirs.push(lib);
    const folder = path.join(lib, 'Band - Hit');
    fs.mkdirSync(folder);
    fs.writeFileSync(path.join(folder, 'Band - Hit.txt'), TXT);
    serverConfig.directories.push(lib);
    await rescan();
    const song = getSongCache().find((s) => s.folder === folder);
    assert.ok(song);
    const form = new FormData();
    form.append('video', new File(['not a video'], 'clip.txt', { type: 'text/plain' }));
    await app.request(`/api/songs/${song.id}/video`, {
      method: 'POST',
      headers: master,
      body: form,
    });
    const txt = fs.readFileSync(path.join(folder, 'Band - Hit.txt'), 'utf-8');
    assert.ok(txt.includes('#TITLE:Hit'), 'the lyrics file now holds the uploaded bytes');
  });

  await t.test('LS-10 concurrent label updates do not lose each other', async () => {
    const lib = mk('melodiq-audit-meta-');
    dirs.push(lib);
    const folder = path.join(lib, 'Composer - Etude');
    fs.mkdirSync(folder);
    const scores = ['a', 'b', 'c', 'd', 'e', 'f'].map((n) => `${n}.musicxml`);
    for (const s of scores) fs.writeFileSync(path.join(folder, s), '<score-partwise/>');
    serverConfig.directories.push(lib);
    await rescan();
    const song = getSongCache().find((s) => s.folder === folder);
    assert.ok(song);
    await Promise.all(
      scores.map((s) =>
        app.request(
          `/api/songs/${song.id}/meta`,
          jsonReq('PUT', { labels: { [s]: `label ${s}` } }, master),
        ),
      ),
    );
    const meta = JSON.parse(fs.readFileSync(path.join(folder, 'song.json'), 'utf-8'));
    assert.deepStrictEqual(Object.keys(meta.labels).sort(), scores);
  });

  await t.test(
    'LS-11 concurrent uploads of the same file name never overwrite each other',
    async () => {
      const lib = mk('melodiq-audit-upload-');
      dirs.push(lib);
      const folder = path.join(lib, 'Composer - Etude');
      fs.mkdirSync(folder);
      fs.writeFileSync(path.join(folder, 'seed.musicxml'), '<score-partwise/>');
      serverConfig.directories.push(lib);
      await rescan();
      const song = getSongCache().find((s) => s.folder === folder);
      assert.ok(song);
      const upload = (content) => {
        const form = new FormData();
        form.append('file', new File([content], 'same.mid', { type: 'audio/midi' }));
        return app.request(`/api/songs/${song.id}/files`, {
          method: 'POST',
          headers: master,
          body: form,
        });
      };
      const results = await Promise.all(['one', 'two', 'three'].map(upload));
      const names = (await Promise.all(results.map((r) => r.json()))).map((b) => b.file);
      assert.strictEqual(new Set(names).size, 3, `stored under ${names.join(', ')}`);
    },
  );
});
