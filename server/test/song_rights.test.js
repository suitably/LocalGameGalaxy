const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { serverConfig } = require('../dist/config.js');
const { createGalaxyServer } = require('../dist/core/app.js');
const {
  getSongCache,
  isScanning,
  scanSongs,
} = require('../dist/plugins/melodiq/services/scanner.js');

const rescan = async () => {
  while (isScanning()) await new Promise((r) => setTimeout(r, 20));
  await scanSongs();
};

test('moving and renaming a song need a right, adding to one does not (#2196)', async (t) => {
  const library = fs.mkdtempSync(path.join(os.tmpdir(), 'melodiq-rights-'));
  const addSong = (id) => {
    const folder = path.join(library, `Band - ${id}`);
    fs.mkdirSync(folder);
    fs.writeFileSync(path.join(folder, `${id}.musicxml`), `<score-partwise id="${id}"/>`);
    fs.writeFileSync(
      path.join(folder, 'song.json'),
      JSON.stringify({ version: 1, id, title: id, artist: 'Band', labels: {}, parts: {} }),
    );
    return folder;
  };
  const source = addSong('source');
  const target = addSong('target');
  const metaOf = (folder) => JSON.parse(fs.readFileSync(path.join(folder, 'song.json'), 'utf-8'));

  const guest = serverConfig.createApiKey('Guest', false, false);
  const editor = serverConfig.createApiKey('Editor', false, false, { allowSongEditing: true });
  const remover = serverConfig.createApiKey('Remover', false, true);
  const manager = serverConfig.createApiKey('Manager', true, false);
  t.after(() => {
    serverConfig.directories = serverConfig.directories.filter((d) => d !== library);
    for (const key of [guest, editor, remover, manager]) serverConfig.deleteApiKey(key.id);
    fs.rmSync(library, { recursive: true, force: true });
  });
  const app = await createGalaxyServer({ port: 0, activePlugins: ['melodiq'] });
  serverConfig.directories.push(library);
  await rescan();

  const send = (key, method, url, body) =>
    app.request(url, {
      method,
      headers: { Authorization: `Bearer ${key.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  const merge = (key, id, into) => send(key, 'POST', `/api/songs/${id}/merge`, { into });
  const meta = (key, id, body) => send(key, 'PUT', `/api/songs/${id}/meta`, body);

  await t.test('merge needs allowSongDeletion: the source song is removed', async () => {
    for (const key of [guest, editor]) {
      const res = await merge(key, 'source', 'target');
      assert.strictEqual(res.status, 403, key.name);
      assert.match((await res.json()).error, /deletion not allowed/);
    }
    assert.strictEqual((await merge(guest, 'nope', 'target')).status, 403, 'tells no ids');
    assert.deepStrictEqual(fs.readdirSync(source).sort(), ['song.json', 'source.musicxml']);
    assert.deepStrictEqual(fs.readdirSync(target).sort(), ['song.json', 'target.musicxml']);
  });

  await t.test('title and artist need allowSongEditing, together with a label too', async () => {
    const label = { labels: { 'target.musicxml': 'Lead' } };
    for (const body of [{ title: 'X' }, { artist: 'X' }, { ...label, title: 'X' }]) {
      for (const key of [guest, remover]) {
        const res = await meta(key, 'target', body);
        assert.strictEqual(res.status, 403, `${key.name} ${JSON.stringify(body)}`);
        assert.match((await res.json()).error, /editing not allowed/);
      }
    }
    const { title, artist, labels } = metaOf(target);
    assert.deepStrictEqual(
      { title, artist, labels },
      { title: 'target', artist: 'Band', labels: {} },
    );
  });

  await t.test('a key without rights still labels scores and adds songs and files', async () => {
    assert.strictEqual(
      (await meta(guest, 'target', { labels: { 'target.musicxml': 'Lead' } })).status,
      200,
    );
    assert.strictEqual(metaOf(target).labels['target.musicxml'], 'Lead');

    const created = await send(guest, 'POST', '/api/songs', { title: 'Mine', artist: 'Guest' });
    assert.strictEqual(created.status, 201);
    const form = new FormData();
    form.append('file', new File(['<score-partwise/>'], 'Mine.musicxml'));
    form.append('label', 'Bass');
    const stored = await app.request(`/api/songs/${(await created.json()).id}/files`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${guest.token}` },
      body: form,
    });
    assert.strictEqual(stored.status, 200);
    assert.strictEqual((await stored.json()).song.scores[0].label, 'Bass');
  });

  await t.test('the right key, a management key included, may do both', async () => {
    assert.strictEqual((await meta(editor, 'target', { title: 'Edited' })).status, 200);
    assert.strictEqual(metaOf(target).title, 'Edited');
    assert.strictEqual((await meta(manager, 'target', { title: 'Managed' })).status, 200);
    assert.strictEqual(metaOf(target).title, 'Managed');

    const lines = [];
    t.mock.method(console, 'log', (line) => lines.push(String(line)));
    assert.strictEqual((await merge(remover, 'source', 'target')).status, 200);
    t.mock.restoreAll();
    assert.ok(!fs.existsSync(source));
    assert.ok(!getSongCache().some((s) => s.id === 'source'));
    const audits = lines.filter((l) => l.startsWith('[Audit] song.merged'));
    assert.strictEqual(audits.length, 1);
    assert.match(audits[0], /by "Remover" .* id="source" folder=".*Band - source" into="target"$/);

    addSong('second');
    await rescan();
    assert.strictEqual((await merge(manager, 'second', 'target')).status, 200);
  });
});
