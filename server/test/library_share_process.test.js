const test = require('node:test');
const assert = require('node:assert');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { installFakeSeparator } = require('../test-support/fake-separator.cjs');
const { ShareStore } = require('../dist/plugins/share/store.js');
const { GrantStore } = require('../dist/plugins/share/grants.js');
const { ProcessService } = require('../dist/plugins/share/process/service.js');
const { ProcessRecords } = require('../dist/plugins/share/process/records.js');
const { ProcessRunner } = require('../dist/plugins/share/process/runner.js');
const { TaskStore } = require('../dist/plugins/share/process/tasks.js');

const sha = (data) => crypto.createHash('sha256').update(data).digest('hex');
const txtFor = (title, extra = '') =>
  `#TITLE:${title}\n#ARTIST:Band\n#MP3:${title}.mp3\n${extra}#BPM:120\n: 0 4 60 La\nE\n`;

const waitFor = async (check, what, timeoutMs = 15000) => {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    const value = await check();
    if (value) return value;
    await new Promise((resolve) => setTimeout(resolve, 30));
  }
  throw new Error(`Timed out waiting for ${what}`);
};

test('separation for a remembered device: routes of the processing server', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'share-process-'));
  const library = path.join(tmp, 'songs');
  fs.mkdirSync(library);
  const fake = installFakeSeparator(path.join(tmp, 'bin'));
  const before = { PATH: process.env.PATH, MODELS_DIR: process.env.MODELS_DIR };
  process.env.PATH = fake.path;
  process.env.MODELS_DIR = path.join(tmp, 'models');
  t.after(async () => {
    process.env.PATH = before.PATH;
    if (before.MODELS_DIR === undefined) delete process.env.MODELS_DIR;
    else process.env.MODELS_DIR = before.MODELS_DIR;
    // a late library scan must not fail the test
    fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 5 });
  });

  const { serverConfig } = require('../dist/config.js');
  serverConfig.addDirectory(library);
  const { createGalaxyServer } = require('../dist/core/app.js');
  const grants = new GrantStore(() => tmp);
  const store = new ShareStore();
  const service = new ProcessService({
    records: new ProcessRecords(() => tmp),
    maxBytes: 5000,
    maxOpen: 1,
  });
  const app = await createGalaxyServer({
    port: 3000,
    activePlugins: ['melodiq'],
    shareStore: store,
    grantStore: grants,
    processService: service,
    processRunner: new ProcessRunner({ tasks: new TaskStore(() => tmp) }),
  });

  const PEER = '192.168.1.5';
  const master = { Authorization: `Bearer ${serverConfig.token}` };
  const call = (url, { headers = {}, method = 'GET', body, raw, address = PEER } = {}) =>
    app.request(
      url,
      {
        method,
        headers: body ? { ...headers, 'Content-Type': 'application/json' } : headers,
        body: raw ?? (body ? JSON.stringify(body) : undefined),
      },
      { incoming: { socket: { remoteAddress: address } } },
    );

  /** A remembered device with its session token. */
  const device = async (id) => {
    const grant = grants.issue('Phone', id);
    const res = await call('/api/share/session', {
      method: 'POST',
      body: { id: grant.id, secret: grant.secret },
    });
    const bearer = { Authorization: `Bearer ${(await res.json()).token}` };
    return { grant, bearer };
  };
  const allow = (grant, process) =>
    call(`/api/share/grants/${grant.id}`, { method: 'PUT', headers: master, body: { process } });

  const phone = await device('phone');

  const song = (title, { audio = `audio of ${title}`, extra = '' } = {}) => {
    const files = { [`${title}.txt`]: txtFor(title, extra), [`${title}.mp3`]: audio };
    const body = {
      type: 'separate',
      title,
      artist: 'Band',
      folder: `Band - ${title}`,
      txtFile: `${title}.txt`,
      recording: `${title}.mp3`,
      files: Object.entries(files).map(([name, data]) => ({
        name,
        size: Buffer.byteLength(data),
        sha256: sha(data),
      })),
    };
    return { files, body };
  };
  const request = (who, body, extra = {}) =>
    call('/api/share/process/requests', { method: 'POST', headers: who.bearer, body, ...extra });
  const put = (who, id, name, raw) =>
    call(`/api/share/process/requests/${id}/files?name=${encodeURIComponent(name)}`, {
      method: 'PUT',
      headers: who.bearer,
      raw,
    });
  const status = async (who, id) =>
    (await call(`/api/share/process/requests/${id}`, { headers: who.bearer })).json();
  const send = async (who, data) => {
    const created = await (await request(who, data.body)).json();
    for (const name of created.missing) {
      assert.strictEqual((await put(who, created.id, name, data.files[name])).status, 200);
    }
    const started = await call(`/api/share/process/requests/${created.id}/start`, {
      method: 'POST',
      headers: who.bearer,
    });
    assert.strictEqual(started.status, 200);
    return created.id;
  };
  const ended = (who, id, state) =>
    waitFor(async () => {
      const view = await status(who, id);
      return view.state === state ? view : null;
    }, state);

  await t.test('without the scope: told so, and nothing is taken', async () => {
    const res = await call('/api/share/process', { headers: phone.bearer });
    assert.deepStrictEqual((await res.json()).reason, 'not_allowed');
    const refused = await request(phone, song('One').body);
    assert.strictEqual(refused.status, 403);
    assert.match((await refused.json()).error, /may not ask for vocal separation/);
    assert.deepStrictEqual(fs.readdirSync(library), []);
    // the owner's switch needs the owner
    const url = `/api/share/grants/${phone.grant.id}`;
    const stranger = await call(url, { method: 'PUT', body: { process: true } });
    assert.strictEqual(stranger.status, 401);
    assert.strictEqual((await allow(phone.grant, 'yes')).status, 400);
    assert.strictEqual((await allow({ id: 'nobody' }, true)).status, 404);
  });

  await t.test('with the scope: available, only for a remembered device on the LAN', async () => {
    assert.strictEqual((await allow(phone.grant, true)).status, 200);
    const res = await call('/api/share/process', { headers: phone.bearer });
    const capability = await res.json();
    assert.deepStrictEqual(capability.reason, null);
    assert.strictEqual(capability.available, true);
    assert.strictEqual(capability.reason, null);
    const outside = await request(phone, song('One').body, { address: '8.8.8.8' });
    assert.strictEqual(outside.status, 403);
    const tunnelled = await request(phone, song('One').body, {
      headers: { ...phone.bearer, 'X-Forwarded-For': '8.8.8.8' },
    });
    assert.strictEqual(tunnelled.status, 403);
    // the token of a one-time share code is no grant
    const { code } = store.open();
    const redeemed = await call('/api/share/redeem', { method: 'POST', body: { code } });
    const guest = { bearer: { Authorization: `Bearer ${(await redeemed.json()).token}` } };
    assert.strictEqual((await request(guest, song('One').body)).status, 401);
    store.close();
  });

  await t.test('a device that connects again does not end what it has running', async () => {
    const connect = async (address) => {
      const res = await call('/api/share/session', {
        method: 'POST',
        body: { id: phone.grant.id, secret: phone.grant.secret },
        address,
      });
      return { Authorization: `Bearer ${(await res.json()).token}` };
    };
    const ask = async (headers, address) =>
      (await call('/api/share/process', { headers, address })).status;
    const second = await connect(PEER);
    assert.strictEqual(await ask(phone.bearer), 200);
    assert.strictEqual(await ask(second), 200);
    // at a new address the old session is over
    const moved = await connect('192.168.1.6');
    assert.strictEqual(await ask(moved, '192.168.1.6'), 200);
    assert.strictEqual(await ask(phone.bearer), 401);
    phone.bearer = await connect(PEER);
  });

  await t.test('refuses files that are no song, and a request above the limit', async () => {
    const { body } = song('One');
    const bad = { ...body, files: [...body.files, { name: 'x.sh', size: 1, sha256: sha('x') }] };
    assert.strictEqual((await request(phone, bad)).status, 400);
    assert.strictEqual((await request(phone, { ...body, type: 'lyrics' })).status, 400);
    const large = await request(phone, song('Big', { audio: 'x'.repeat(6000) }).body);
    assert.strictEqual(large.status, 413);
    assert.match((await large.json()).error, /too large/);
    assert.deepStrictEqual(fs.readdirSync(library), []);
  });

  await t.test('an upload that is larger or other than announced is not kept', async () => {
    const data = song('Damaged');
    const { id } = await (await request(phone, data.body)).json();
    assert.strictEqual((await put(phone, id, 'Damaged.mp3', 'x'.repeat(100))).status, 413);
    assert.strictEqual((await put(phone, id, 'Damaged.mp3', 'audio of Damageb')).status, 400);
    assert.strictEqual((await put(phone, id, 'other.mp3', 'x')).status, 409);
    assert.strictEqual((await status(phone, id)).missing.length, 2);
    const start = `/api/share/process/requests/${id}/start`;
    const early = await call(start, { method: 'POST', headers: phone.bearer });
    assert.strictEqual(early.status, 409);

    // the queue has one place: it is taken
    const full = await request(phone, song('Two').body);
    assert.strictEqual(full.status, 429);
    assert.match((await full.json()).error, /busy/);
    const url = `/api/share/process/requests/${id}`;
    const cancelled = await call(url, { method: 'DELETE', headers: phone.bearer });
    assert.strictEqual((await cancelled.json()).state, 'cancelled');
    assert.deepStrictEqual(fs.readdirSync(library), []);
  });

  await t.test('imports the song, separates it, and needs no upload the second time', async () => {
    fake.setMode('ok');
    const data = song('One');
    const id = await send(phone, data);
    const view = await ended(phone, id, 'done');
    assert.deepStrictEqual(view.stems, {
      vocals: 'One_(Vocals)_fake.mp3',
      instrumental: 'One_(Instrumental)_fake.mp3',
    });
    const folder = path.join(library, 'Band - One');
    assert.ok(fs.readFileSync(path.join(folder, 'One.txt'), 'utf-8').includes('#VOCALS:One_'));
    assert.deepStrictEqual(fs.readdirSync(library), ['Band - One']);

    const again = await (await request(phone, data.body)).json();
    assert.strictEqual(again.state, 'done');
    assert.strictEqual(again.songId, view.songId);
    // a device sees only its own requests
    const other = await device('other');
    await allow(other.grant, true);
    const foreign = await call(`/api/share/process/requests/${id}`, { headers: other.bearer });
    assert.strictEqual(foreign.status, 404);
  });

  await t.test('a finished download says which song it is and whether it lacks stems', () => {
    const { DOWNLOAD_JOBS } = require('../dist/plugins/melodiq/services/jobStore.js');
    const { getDownloadJobsList } = require('../dist/plugins/melodiq/services/queueManager.js');
    const job = (title, status) => ({
      jobId: title,
      artist: 'Band',
      title,
      targetDir: path.join(library, `Band - ${title}`),
      safeName: title,
      status,
      progress: 0,
      log: [],
      error: null,
    });
    DOWNLOAD_JOBS.set('One', job('One', 'done'));
    DOWNLOAD_JOBS.set('Open', job('Open', 'running'));
    const listed = getDownloadJobsList();
    DOWNLOAD_JOBS.clear();
    assert.strictEqual(listed[0].separable, false);
    assert.ok(listed[0].librarySongId);
    assert.strictEqual(listed[1].librarySongId, undefined);
  });

  await t.test('the same recording without stems is separated without an upload', async () => {
    const folder = path.join(library, 'Here already');
    fs.mkdirSync(folder);
    fs.writeFileSync(path.join(folder, 'Mine.txt'), txtFor('Mine'));
    fs.writeFileSync(path.join(folder, 'Mine.mp3'), 'audio of Mine');
    const { refreshSongFolder } = require('../dist/plugins/melodiq/services/scanner.js');
    await refreshSongFolder(folder);
    const created = await (await request(phone, song('Mine').body)).json();
    assert.deepStrictEqual(created.missing, []);
    await ended(phone, created.id, 'done');
    assert.ok(!fs.existsSync(path.join(library, 'Band - Mine')));
  });

  await t.test('a failed job is reported with its reason', async () => {
    fake.setMode('fail');
    const id = await send(phone, song('Fails'));
    const view = await ended(phone, id, 'failed');
    assert.match(view.error, /exit code 1/);
  });

  await t.test('removing the scope ends a running job', async () => {
    fake.setMode('wait');
    const id = await send(phone, song('Slow'));
    await ended(phone, id, 'running');
    const { SEPARATOR_JOBS } = require('../dist/plugins/melodiq/services/jobStore.js');
    const running = () => [...SEPARATOR_JOBS.values()].filter((j) => j.status === 'running');
    assert.strictEqual(running().length, 1);
    assert.strictEqual((await allow(phone.grant, false)).status, 200);
    assert.strictEqual(running().length, 0);
    const refused = await call(`/api/share/process/requests/${id}`, { headers: phone.bearer });
    assert.strictEqual(refused.status, 403);
    await allow(phone.grant, true);
    assert.strictEqual((await status(phone, id)).state, 'cancelled');
    // the song stays in the library, without stems
    const files = fs.readdirSync(path.join(library, 'Band - Slow')).sort();
    assert.deepStrictEqual(files, ['Slow.mp3', 'Slow.txt']);
  });

  await t.test('revoking the grant ends an upload', async () => {
    const data = song('Revoked');
    const { id } = await (await request(phone, data.body)).json();
    await put(phone, id, 'Revoked.mp3', data.files['Revoked.mp3']);
    const url = `/api/share/grants/${phone.grant.id}`;
    assert.strictEqual((await call(url, { method: 'DELETE', headers: master })).status, 200);
    assert.strictEqual((await request(phone, data.body)).status, 401);
    assert.ok(!fs.readdirSync(library).some((name) => name.startsWith('.process-')));
  });
});
