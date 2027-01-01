const test = require('node:test');
const assert = require('node:assert');

const { linkCalls, startWith } = require('../test-support/share-one-plugin.cjs');

test('library sharing without the Tabletop plugin', async (t) => {
  const { scanGames } = require('../dist/plugins/tabletop/services/scanner.js');
  const { dir, call, shared } = await startWith(t, ['melodiq']);
  // even when the games were read for another reason
  await scanGames();

  await t.test('the manifest holds the songs and no table games', async () => {
    const { items } = await (await shared('/api/share/manifest')).json();
    assert.deepStrictEqual(
      items.map((i) => [i.kind, i.title, i.files]),
      [['song', 'Song', 2]],
    );
    const { getGameCache } = require('../dist/plugins/tabletop/services/scanner.js');
    const [game] = getGameCache();
    assert.strictEqual(game.name, 'Own Game');
    const url = `/api/share/items/tabletop/${encodeURIComponent(game.id)}`;
    assert.strictEqual((await shared(url)).status, 404);
    assert.strictEqual((await shared(`${url}/file?name=game.json`)).status, 404);
  });

  await t.test('the routes for vocal separation are there', async () => {
    for (const url of ['process', 'process/hosts', 'process/songs', 'auto']) {
      assert.strictEqual((await call(`/api/share/pull/${url}`)).status, 200, url);
    }
    const link = linkCalls(dir);
    assert.strictEqual((await link('/api/share/process')).status, 200);
    // the route exists: an empty request is refused as such
    assert.strictEqual((await link('/api/share/process/requests', 'POST')).status, 400);
  });
});
