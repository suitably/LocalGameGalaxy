const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('tabletop audit', async (t) => {
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const { publicImages } = require('../dist/plugins/tabletop/services/publicImageFetch.js');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tabletop-audit-'));
  serverConfig.tabletopDirectories = [dir];
  const app = await createGalaxyServer({ port: 0, activePlugins: ['tabletop'] });
  const alice = serverConfig.createApiKey('Alice audit', false, false, {
    allowTabletopSaves: true,
  });
  t.after(() => {
    serverConfig.deleteApiKey(alice.id);
    serverConfig.tabletopDirectories = [];
    fs.rmSync(dir, { recursive: true, force: true });
  });

  await t.test('LS-12 concurrent saves with the same name give one 201 and one 409', async () => {
    const post = () =>
      app.request('/api/tabletop/saves', {
        method: 'POST',
        headers: { Authorization: `Bearer ${alice.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Round 1',
          gameId: 'game-x',
          game: { name: 'X', widgets: { a: { type: 'card' } } },
        }),
      });
    const statuses = (await Promise.all([post(), post(), post()])).map((r) => r.status).sort();
    assert.deepStrictEqual(statuses, [201, 409, 409]);
  });

  await t.test(
    'LS-13 the whole IPv6 link-local range fe80::/10 is rejected for stored images',
    () => {
      assert.strictEqual(publicImages.isPublicUrl('http://[fe80::1]/a.png'), false);
      for (const host of ['fe90::1', 'fea0::1', 'febf::1']) {
        assert.strictEqual(publicImages.isPublicUrl(`http://[${host}]/a.png`), false, host);
      }
    },
  );
});
