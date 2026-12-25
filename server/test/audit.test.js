const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

test('Privileged and destructive actions are logged with their actor (#1755)', async (t) => {
  const { serverConfig } = require('../dist/config.js');
  const { createGalaxyServer } = require('../dist/core/app.js');
  const { PairingStore } = require('../dist/core/pairing.js');
  const { addOrUpdateSongInCache } = require('../dist/plugins/melodiq/services/scanner.js');

  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'nexumia-audit-')));
  const library = path.join(tmp, 'library');
  const games = path.join(tmp, 'games');
  for (const dir of [library, games]) fs.mkdirSync(dir);
  const pairingStore = new PairingStore();
  const app = await createGalaxyServer({ activePlugins: ['melodiq', 'tabletop'], pairingStore });
  const logged = t.mock.method(console, 'log', () => {}).mock;
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

  const ADDRESS = '192.168.1.20';
  const env = { incoming: { socket: { remoteAddress: ADDRESS } } };
  /** Sends a request; returns its status, answer and the audit lines it caused. */
  const send = async (method, url, { token = serverConfig.token, ...body } = {}) => {
    logged.resetCalls();
    const init = {
      method,
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      ...(method === 'GET' ? {} : { body: JSON.stringify(body) }),
    };
    const res = await app.request(url, init, env);
    const lines = logged.calls
      .map(({ arguments: [line] }) => String(line))
      .filter((line) => line.startsWith('[Audit] '))
      .map((line) => line.slice('[Audit] '.length));
    for (const line of lines) assert.ok(!line.includes(token), 'no token in the log');
    return { status: res.status, body: await res.json(), lines };
  };
  const MASTER = `by master token from ${ADDRESS}`;
  const ANYBODY = `by unknown from ${ADDRESS}`;

  await t.test('pairing: refused, redeemed, rate-limited', async () => {
    const pair = (code, name) => send('POST', '/api/pair', { code, name });
    assert.deepStrictEqual((await pair('wrong')).lines, [`pairing.refused ${ANYBODY}`]);
    const { code } = pairingStore.issue();
    const { body, lines } = await pair(code, 'Tablet');
    assert.deepStrictEqual(lines, [
      `pairing.redeemed ${ANYBODY} key="${body.keyId}" name="Paired: Tablet"`,
    ]);
    assert.ok(!lines[0].includes(body.token) && !lines[0].includes(code));
    for (let i = 0; i < 5; i++) await pair('wrong');
    assert.deepStrictEqual((await pair('wrong')).lines, [`pairing.rate_limited ${ANYBODY}`]);
  });

  await t.test('API keys: created, changed, deleted; a key acts under its name', async () => {
    const url = '/api/config/apikeys';
    const { body: key, lines } = await send('POST', url, { name: 'TV' });
    const about = (management) => `key="${key.id}" name="TV" management="${management}"`;
    assert.deepStrictEqual(lines, [`apikey.created ${MASTER} ${about(false)}`]);
    const one = `${url}/${key.id}`;
    const changed = await send('PUT', one, { allowManagement: true });
    assert.deepStrictEqual(changed.lines, [`apikey.changed ${MASTER} ${about(true)}`]);
    const deleted = await send('DELETE', one, { token: key.token });
    const BY_KEY = `by "TV" (${key.id}) from ${ADDRESS}`;
    assert.deepStrictEqual(deleted.lines, [`apikey.deleted ${BY_KEY} ${about(true)}`]);
    assert.deepStrictEqual((await send('DELETE', one)).lines, [], 'nothing deleted');
  });

  await t.test('a name cannot fake a second line', async () => {
    const name = 'x"\n[Audit] song.deleted \u2028by master';
    const { lines } = await send('POST', '/api/config/apikeys', { name });
    assert.strictEqual(lines.length, 1);
    assert.match(lines[0], /name="x\\"\[Audit\] song\.deleted by master" management="false"$/);
  });

  await t.test('library share: opened, refused, redeemed, closed', async () => {
    const { body, lines } = await send('POST', '/api/share/open');
    assert.deepStrictEqual(lines, [`share.opened ${MASTER}`]);
    const redeem = (code) => send('POST', '/api/share/redeem', { code, name: 'NAS' });
    assert.deepStrictEqual((await redeem('wrong')).lines, [`share.refused ${ANYBODY}`]);
    const redeemed = await redeem(body.code);
    assert.deepStrictEqual(redeemed.lines, [`share.redeemed ${ANYBODY} device="NAS"`]);
    assert.deepStrictEqual((await send('POST', '/api/share/close')).lines, [
      `share.closed ${MASTER}`,
    ]);
  });

  await t.test('library folders: only what really changed', async () => {
    for (const [url, name, folder] of [
      ['/api/config/directories', 'songs', library],
      ['/api/tabletop/config/directories', 'tabletop', games],
    ]) {
      const about = `library="${name}" folder="${folder}"`;
      const add = () => send('POST', url, { path: folder });
      assert.deepStrictEqual((await add()).lines, [`directory.added ${MASTER} ${about}`]);
      assert.deepStrictEqual((await add()).lines, []);
      const removed = await send('DELETE', url, { path: folder });
      assert.deepStrictEqual(removed.lines, [`directory.removed ${MASTER} ${about}`]);
    }
  });

  await t.test('a deleted song', async () => {
    serverConfig.addDirectory(library);
    const folder = path.join(library, 'Band - Song');
    fs.mkdirSync(folder);
    const txt = path.join(folder, 's.txt');
    fs.writeFileSync(path.join(folder, 's.mp3'), 'x');
    fs.writeFileSync(txt, '#TITLE:Song\n#ARTIST:Band\n#MP3:s.mp3\n#BPM:300\n: 0 4 60 la\nE\n');
    await addOrUpdateSongInCache(txt);
    const { id } = (await send('GET', '/api/songs')).body[0];
    const { lines } = await send('DELETE', `/api/songs/${id}`);
    assert.deepStrictEqual(lines, [`song.deleted ${MASTER} id="${id}" folder="${folder}"`]);
    assert.ok(!fs.existsSync(folder));
  });

  await t.test('a deleted tabletop game and table state', async () => {
    serverConfig.addTabletopDirectory(games);
    const game = {
      piece: { id: 'piece', type: 'button' },
      _meta: { version: 7, info: { name: 'Chess' } },
    };
    const { status, body } = await send('POST', '/api/tabletop/games', { name: 'Chess', game });
    assert.strictEqual(status, 201, JSON.stringify(body));
    const save = await send('POST', '/api/tabletop/saves', {
      gameId: body.id,
      name: 'Round 1',
      game,
    });
    assert.strictEqual(save.status, 201, JSON.stringify(save.body));
    assert.deepStrictEqual((await send('DELETE', `/api/tabletop/saves/${save.body.id}`)).lines, [
      `tabletop.save_deleted ${MASTER} id="${save.body.id}" name="Round 1"`,
    ]);
    assert.deepStrictEqual((await send('DELETE', `/api/tabletop/games/${body.id}`)).lines, [
      `tabletop.game_deleted ${MASTER} id="${body.id}" name="${body.name}"`,
    ]);
  });

  await t.test('rejected tokens: address and path, at most ten a minute', async () => {
    let now = Date.now() + 120_000;
    t.mock.method(Date, 'now', () => now);
    const guess = () => send('GET', '/api/auth/me?token=guess', { token: 'guess' });
    const line = `token.rejected ${ANYBODY} path="/api/auth/me"`;
    for (let i = 0; i < 10; i++) assert.deepStrictEqual((await guess()).lines, [line]);
    for (let i = 0; i < 3; i++) assert.deepStrictEqual((await guess()).lines, []);
    now += 60_000;
    assert.deepStrictEqual((await guess()).lines, [`${line} skippedBefore="3"`]);
  });
});
